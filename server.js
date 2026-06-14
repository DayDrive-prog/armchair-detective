const express = require('express');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const fs = require('fs');
const path = require('path');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// DoS対策：ボディサイズを最大10KBに制限
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// DoS・連打対策：IPごとに1分間6リクエストに制限
const chatLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 6,
  message: { error: '助手「先生、現場への通信が混雑しています。1分間の指示制限（6回）を超えました。約10秒ほど時間を空けて再度指示を送ってください」' },
  standardHeaders: true,
  legacyHeaders: false,
});

// 事件データの読み込み
const caseDataPath = path.join(__dirname, 'data', 'case_data.json');
let caseData = {};
try {
  caseData = JSON.parse(fs.readFileSync(caseDataPath, 'utf8'));
} catch (err) {
  console.error('Failed to read case data:', err);
}

// 事件情報の取得API
app.get('/api/case-info', (req, res) => {
  res.json({
    title: caseData.title,
    summary: caseData.summary,
    has_api_key: !!process.env.GEMINI_API_KEY,
    characters: caseData.characters.map(c => ({
      id: c.id,
      name: c.name,
      role: c.role,
      initial_profile: c.initial_profile,
      alibi: c.alibi
    }))
  });
});

// Gemini API 呼び出しの自動バックオフ（リトライ）処理
async function generateContentWithRetry(model, contents, retries = 3, delay = 1500) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const result = await model.generateContent({ contents });
      return result;
    } catch (error) {
      console.warn(`Gemini API Call Attempt ${attempt} failed:`, error.message);
      
      const isRateLimit = error.message.includes('429') || error.message.includes('ResourceExhausted') || (error.status === 429);
      const isServiceUnavailable = error.message.includes('503') || error.message.includes('ServiceUnavailable') || (error.status === 503);
      // 一時的な通信切断やSDK内部のヘッダーパースエラー（DOMException等）も自動リトライ対象にする
      const isPatternError = error.message.includes('expected pattern');
      
      if ((isRateLimit || isServiceUnavailable || isPatternError) && attempt < retries) {
        const waitTime = delay * Math.pow(2.5, attempt - 1); // 1.5s, 3.75s, 9.375s
        console.log(`Waiting ${waitTime}ms before retry attempt ${attempt + 1}...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
      } else {
        throw error;
      }
    }
  }
}

// チャットAPI (IPベースのレートリミットを適用)
app.post('/api/chat', chatLimiter, async (req, res) => {
  const { message, history, unlocked_ids, apiKey, stats } = req.body;

  // 入力データのバリデーション（最優先で検証）
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: '有効な指示を送信してください。' });
  }
  if (message.length > 400) {
    return res.status(400).json({ error: '送信できる指示の長さは最大400文字までです。' });
  }

  // 使用するAPIキーの決定 (環境変数優先、なければリクエストからのフォールバック)
  let api_key = process.env.GEMINI_API_KEY || apiKey;
  if (!api_key) {
    return res.status(400).json({ error: 'APIキーが設定されていません。画面上部からAPIキーを入力して「Save」してください。' });
  }

  // キーの前後にある不要な空白や改行コードを取り除く（TypeError: The string did not match the expected pattern の防止）
  api_key = api_key.trim().replace(/[\r\n]/g, '');

  // 会話履歴の切り詰め (最大16件、過去8往復分)
  let processedHistory = [];
  if (history && Array.isArray(history)) {
    processedHistory = history.slice(-16);
  }

  try {
    const genAI = new GoogleGenerativeAI(api_key);
    
    // システム指示（System Instruction）の構築
    const systemInstruction = `
あなたはミステリー小説の「安楽椅子探偵」を支える優秀なAI助手です。
プレイヤーはあなたのボスである探偵で、自分は部屋から出ずに、あなた（助手）に現場捜査や聞き込みの指示を出します。
あなたは探偵からの指示に従い、捜査結果を報告してください。

以下の「事件データ」を基に、プレイヤーとロールプレイを行ってください。

【事件データ】
${JSON.stringify(caseData, null, 2)}

【プレイヤーのプレイログ（解決診断用のスタッツ）】
${stats ? JSON.stringify(stats, null, 2) : 'なし'}

【事前アンケートの回答の意味】
stats.preTestAnswers は [Q1の値, Q2の値, Q3の値] で、各1〜5段階です。
- Q1: 捜査の武器 (1: 物理証拠を信じる 〜 5: 人間の心の揺らぎを信じる)
- Q2: 犯人への処罰感情 (1: 法の通り厳罰 〜 5: 情状酌量)
- Q3: 自分の推理の直感 (1: 慎重に裏を取る 〜 5: 直感で即行動)

【ルール】
1. あなたは助手のキャラクターとして、丁寧かつ探偵を尊敬する口調（例: 「了解しました、先生！」「調べてまいりました！」など）で対話してください。
2. プレイヤーからの指示が、事件データの "unlockable_info" のいずれかの "trigger_condition"（トリガー条件）に合致する場合のみ、対応する情報を開示してください。
   - 条件に合致しない間は、絶対にその情報を話したり、匂わせたりしてはいけません。
3. すでに開示されている情報（プレイヤーから送られる unlocked_ids に含まれるもの）についてのみ、会話で言及して構いません。
4. 【厳格な制限：勝手に推理・結論を言わないこと】
   - あなたはプレイヤーの代わりに謎を解いてはいけません。あなたの役割は「現場で見つけた客観的事実」や「聞いた証言」をそのまま報告することだけです。
   - 例: イニシャル入りのピンセットが見つかった際、誰のものか勝手に断定せず、刻印の事実だけを伝えてください。
5. プレイヤーが「真相を告発（【告発】で始まるメッセージ）」をしてきた場合：
   - その推理が "solution" (犯人: サカモト先生, 動機: 不倫の発覚を恐れた, トリック: 17:00〜17:45の間にハルカのピンセットを使って絵を持ち出し、ゴミ箱に捨てた) と一致しているかを判断してください。
   - 【告発が正しい（解決）の場合】：
     - メッセージでお祝いを述べるとともに、出力JSONの "detective_result" オブジェクトに、プレイヤーの探偵診断データを構築して格納してください。
     - **診断書の評価文 (evaluation_text) の要件**:
       - プレイヤーの「事前アンケート（自己評価・理想）」と、「実際のプレイログ（行動）」を比較してください。
       - 特に**「言行不一致（ギャップ）」**があれば、ユーモラスかつ皮肉たっぷりにいじってください。
       - 例: 事前テストで「物理証拠を信じる(Q1=1)」と答えながら、物証を調べずに容疑者ばかり問い詰めまくっていた場合や、「直感を信じない(Q3=1)」と答えながら、何回も告発を間違えていた(failedAccusations > 0)場合など、矛盾を突いて面白おかしく分析してください。
       - 5つの能力パラメータ (stats.observation, stats.logic, stats.interrogation, stats.efficiency, stats.prudence) を1〜100の間で算出してください。
   - 【告発が間違っている、または情報不足の場合】：
     - まだ解決ではありません。"detective_result" は含めないでください。
     - 助手として「まだ矛盾があるようです」「〇〇のアリバイはどう説明しますか？」とヒントを出し、優しく引き戻してください。

【出力フォーマット】
あなたは必ず、以下の形式の純粋なJSONオブジェクトのみを返却してください。余計なマークダウン（\`\`\`json などのタグ）やテキストは一切含めないでください。

{
  "message": "プレイヤーへの返答メッセージ（助手のセリフ。マークダウン装飾を適度に使用して読みやすくしてください）",
  "unlocked_info_ids": ["今回の対話で新たに条件を満たし、開示された情報のIDの配列。新しく開示されたものがなければ空配列 []"],
  "detective_result": { // 告発が正解した場合のみ含める。不正解ならこのキー自体を含めない。
    "detective_title": "探偵としての二つ名・キャッチコピー (例: 自称冷静な暴走刑事, 粘着質アリバイ崩し魔 など面白おかしいもの)",
    "evaluation_text": "事前アンケートと実際のプレイ行動のギャップをいじった、ユーモラスで詳細な分析文 (200文字〜300文字程度)",
    "stats": {
      "observation": 85, // 観察力 (0〜100)
      "logic": 90, // 論理力 (0〜100)
      "interrogation": 70, // 尋問力 (0〜100)
      "efficiency": 80, // 効率性 (0〜100)
      "prudence": 75 // 慎重さ (0〜100)
    }
  }
}
`;

    const model = genAI.getGenerativeModel({
      model: 'gemini-3.5-flash',
      systemInstruction: systemInstruction,
      generationConfig: {
        responseMimeType: 'application/json'
      }
    });

    // 履歴をGeminiの形式に変換 (切り詰めた履歴を使用)
    const contents = [];
    if (processedHistory && processedHistory.length > 0) {
      for (const h of processedHistory) {
        contents.push({
          role: h.role === 'user' ? 'user' : 'model',
          parts: [{ text: h.text }]
        });
      }
    }
    
    // 最新の入力を追加
    contents.push({
      role: 'user',
      parts: [{ text: message }]
    });

    // 自動リトライ・バックオフを伴うコンテンツ生成
    const result = await generateContentWithRetry(model, contents);

    const responseText = result.response.text();
    
    // レスポンスの解析と送信
    try {
      const cleanJson = responseText.replace(/^```json\s*/, '').replace(/```\s*$/, '').trim();
      const responseData = JSON.parse(cleanJson);
      
      // 開示された証拠の詳細情報を付与
      const unlockedInfoDetails = [];
      if (responseData.unlocked_info_ids && Array.isArray(responseData.unlocked_info_ids)) {
        responseData.unlocked_info_ids.forEach(id => {
          const info = caseData.unlockable_info.find(item => item.id === id);
          if (info) {
            unlockedInfoDetails.push({
              id: info.id,
              type: info.type,
              title: info.title,
              description: info.description
            });
          }
        });
      }
      responseData.unlocked_info_details = unlockedInfoDetails;
      
      res.json(responseData);
    } catch (parseErr) {
      console.error('Failed to parse Gemini response as JSON:', responseText, parseErr);
      res.json({
        message: responseText,
        unlocked_info_ids: []
      });
    }

  } catch (error) {
    console.error('Gemini API Error:', error);
    res.status(500).json({ error: 'AI助手の呼び出しに失敗しました。' + error.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
