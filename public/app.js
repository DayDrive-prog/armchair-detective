function init() {
  // DOM要素の取得 (安全にハンドリングするため、取得後にnullチェックを行う)
  const apiKeyContainer = document.getElementById('api-key-container');
  const apiKeyInput = document.getElementById('api-key-input');
  const saveKeyBtn = document.getElementById('save-key-btn');
  const caseSummaryText = document.getElementById('case-summary-text');
  const suspectsList = document.getElementById('suspects-list');
  const evidenceList = document.getElementById('evidence-list');
  const evidenceCount = document.getElementById('evidence-count');
  const noEvidencePlaceholder = document.getElementById('no-evidence-placeholder');
  const chatMessages = document.getElementById('chat-messages');
  const chatInput = document.getElementById('chat-input');
  const sendBtn = document.getElementById('send-btn');
  const solveBtn = document.getElementById('solve-btn');
  
  // ステータス表示
  const statusIndicator = document.querySelector('.status-indicator');
  const statusText = document.querySelector('.status-text');

  // モーダル要素
  const solveModal = document.getElementById('solve-modal');
  const accuseKiller = document.getElementById('accuse-killer');
  const accuseMotive = document.getElementById('accuse-motive');
  const accuseTrick = document.getElementById('accuse-trick');
  const modalCancelBtn = document.getElementById('modal-cancel-btn');
  const modalSubmitBtn = document.getElementById('modal-submit-btn');

  // 事前テスト要素
  const preTestOverlay = document.getElementById('pre-test-overlay');
  const preTestForm = document.getElementById('pre-test-form');
  const q1Range = document.getElementById('q1-range');
  const q2Range = document.getElementById('q2-range');
  const q3Range = document.getElementById('q3-range');

  // リザルト要素
  const resultOverlay = document.getElementById('result-overlay');
  const resultDetectiveTitle = document.getElementById('result-detective-title');
  const resultDetectiveEval = document.getElementById('result-detective-eval');
  const barObservation = document.getElementById('bar-observation');
  const barLogic = document.getElementById('bar-logic');
  const barInterrogation = document.getElementById('bar-interrogation');
  const barEfficiency = document.getElementById('bar-efficiency');
  const barPrudence = document.getElementById('bar-prudence');
  const valObservation = document.getElementById('val-observation');
  const valLogic = document.getElementById('val-logic');
  const valInterrogation = document.getElementById('val-interrogation');
  const valEfficiency = document.getElementById('val-efficiency');
  const valPrudence = document.getElementById('val-prudence');
  
  const statTurns = document.getElementById('stat-turns');
  const statDuration = document.getElementById('stat-duration');
  const statFailed = document.getElementById('stat-failed');
  const statTurnsCompare = document.getElementById('stat-turns-compare');
  const statDurationCompare = document.getElementById('stat-duration-compare');
  const statFailedCompare = document.getElementById('stat-failed-compare');
  
  const shareText = document.getElementById('share-text');
  const shareXBtn = document.getElementById('share-x-btn');
  const copyShareBtn = document.getElementById('copy-share-btn');
  const retryBtn = document.getElementById('retry-btn');

  // スマホ用タブ切り替え要素
  const tabBoardBtn = document.getElementById('tab-board-btn');
  const tabChatBtn = document.getElementById('tab-chat-btn');
  const boardPane = document.getElementById('board-pane');
  const chatPane = document.getElementById('chat-pane');
  const boardBadge = document.getElementById('board-badge');

  // アプリケーションの状態管理
  let chatHistory = [];
  let unlockedIds = new Set();
  const allUnlockedEvidences = [];
  
  let preTestAnswers = [3, 3, 3];
  let startTime = null;
  let chatCount = 0;
  let failedAccusations = 0;
  let activeTab = 'chat';
  
  let suspectInterrogations = {
    haruka: 0,
    yuuto: 0,
    teacher: 0
  };

  // 初期タブの設定 (スマホ時、最初はチャット画面を表示)
  function initMobileTabs() {
    if (!boardPane || !chatPane || !tabBoardBtn || !tabChatBtn) return;
    
    if (window.innerWidth <= 768) {
      boardPane.classList.remove('active');
      chatPane.classList.add('active');
      tabBoardBtn.classList.remove('active');
      tabChatBtn.classList.add('active');
      activeTab = 'chat';
    } else {
      boardPane.classList.add('active');
      chatPane.classList.add('active');
    }
  }

  // リサイズハンドラー
  window.addEventListener('resize', initMobileTabs);

  // タブボタンイベントの登録
  if (tabBoardBtn && boardPane && chatPane && tabChatBtn && boardBadge) {
    tabBoardBtn.addEventListener('click', () => {
      boardPane.classList.add('active');
      chatPane.classList.remove('active');
      tabBoardBtn.classList.add('active');
      tabChatBtn.classList.remove('active');
      activeTab = 'board';
      boardBadge.style.display = 'none';
    });
  }

  if (tabChatBtn && boardPane && chatPane && tabBoardBtn) {
    tabChatBtn.addEventListener('click', () => {
      boardPane.classList.remove('active');
      chatPane.classList.add('active');
      tabBoardBtn.classList.remove('active');
      tabChatBtn.classList.add('active');
      activeTab = 'chat';
    });
  }
  // APIキーの読み込みと保存 (テスト環境のフォールバック用)
  if (apiKeyInput) {
    const savedApiKey = localStorage.getItem('gemini_api_key');
    if (savedApiKey) {
      apiKeyInput.value = savedApiKey;
    }
  }

  if (saveKeyBtn && apiKeyInput) {
    saveKeyBtn.addEventListener('click', () => {
      localStorage.setItem('gemini_api_key', apiKeyInput.value.trim());
      alert('API Keyを保存しました。');
    });
  }

  // 事前テスト送信処理
  if (preTestForm && preTestOverlay && q1Range && q2Range && q3Range) {
    preTestForm.addEventListener('submit', (e) => {
      e.preventDefault();
      
      preTestAnswers = [
        parseInt(q1Range.value),
        parseInt(q2Range.value),
        parseInt(q3Range.value)
      ];

      preTestOverlay.style.display = 'none';
      startTime = Date.now();
      initMobileTabs();
      loadCaseInfo();
    });
  }

  // 初期情報のロード
  async function loadCaseInfo() {
    try {
      const res = await fetch('/api/case-info');
      const data = await res.json();
      
      // サーバー側にAPIキーが設定されていない場合のみ、UIに入力欄を表示
      if (!data.has_api_key && apiKeyContainer) {
        apiKeyContainer.style.display = 'flex';
      }
      
      if (caseSummaryText) {
        caseSummaryText.textContent = data.summary;
      }
      
      if (suspectsList) {
        suspectsList.innerHTML = '';
        data.characters.forEach(char => {
          const card = document.createElement('div');
          card.className = 'board-card suspect-card';
          card.innerHTML = `
            <div class="name">${char.name}</div>
            <div class="role">${char.role}</div>
            <div class="alibi"><strong>アリバイ:</strong> ${char.alibi}</div>
          `;
          suspectsList.appendChild(card);
        });
      }

      addAssistantInitialMessage();

    } catch (err) {
      console.error('Failed to load case info:', err);
      if (caseSummaryText) {
        caseSummaryText.textContent = '事件情報の読み込みに失敗しました。';
      }
    }
  }

  function addAssistantInitialMessage() {
    const initialText = "先生、お疲れ様です！美術室から絵が消えた件ですが、一体何から調べましょうか？\n容疑者たちの話を聞くこともできますし、現場の美術室を調べるよう指示をいただければ、私が行ってまいります！\n何でも指示を出してください。";
    appendMessage('assistant', initialText);
    chatHistory.push({ role: 'assistant', text: initialText });
  }

  // メッセージ追加
  function appendMessage(role, text, isNew = false) {
    if (!chatMessages) return Promise.resolve();

    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role}`;
    
    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    messageDiv.appendChild(contentDiv);
    chatMessages.appendChild(messageDiv);
    
    chatMessages.scrollTop = chatMessages.scrollHeight;

    if (role === 'assistant' && isNew) {
      return typeMessage(contentDiv, text, 15);
    } else {
      contentDiv.innerHTML = formatMarkdown(text);
      return Promise.resolve();
    }
  }

  function typeMessage(element, text, speed) {
    let i = 0;
    element.innerHTML = '';
    return new Promise((resolve) => {
      function type() {
        if (i < text.length) {
          element.innerHTML = formatMarkdown(text.slice(0, i + 1));
          i++;
          if (chatMessages) {
            chatMessages.scrollTop = chatMessages.scrollHeight;
          }
          setTimeout(type, speed);
        } else {
          element.innerHTML = formatMarkdown(text);
          resolve();
        }
      }
      type();
    });
  }

  function formatMarkdown(text) {
    return text
      .replace(/\n/g, '<br>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  }

  // 証拠品のアンロック処理
  function unlockEvidence(evidences) {
    if (!evidences || evidences.length === 0 || !evidenceList) return;

    let newlyUnlocked = false;

    evidences.forEach(ev => {
      if (unlockedIds.has(ev.id)) return;

      unlockedIds.add(ev.id);
      allUnlockedEvidences.push(ev);
      newlyUnlocked = true;

      if (noEvidencePlaceholder) {
        noEvidencePlaceholder.style.display = 'none';
      }

      const card = document.createElement('div');
      card.className = 'board-card evidence-card';
      card.innerHTML = `
        <h4><span class="badge">${ev.type === 'evidence' ? '物証' : '証言'}</span> ${ev.title}</h4>
        <p>${ev.description}</p>
      `;
      
      evidenceList.insertBefore(card, evidenceList.firstChild);
      
      if (evidenceCount) {
        evidenceCount.textContent = allUnlockedEvidences.length;
      }
    });

    if (newlyUnlocked) {
      if (window.innerWidth <= 768 && activeTab === 'chat' && boardBadge) {
        boardBadge.style.display = 'inline-block';
        appendMessage('system-message', `【捜査ボード更新】新しい手がかり「${evidences[0].title}」が追加されました！ボードをチェックしてください。`);
      }
    }
  }

  // チャット送信処理
  async function handleSend() {
    if (!chatInput) return;
    const text = chatInput.value.trim();
    if (!text) return;

    // 悪意のある長文対策（クライアント側防衛）
    if (text.length > 400) {
      alert('指示が長すぎます。400文字以内で簡潔に伝えてください。');
      return;
    }

    chatCount++;
    
    if (text.includes('ハルカ')) suspectInterrogations.haruka++;
    if (text.includes('ユウト')) suspectInterrogations.yuuto++;
    if (text.includes('先生') || text.includes('サカモト')) suspectInterrogations.teacher++;

    const isAccusation = text.startsWith('【告発】');

    chatInput.value = '';
    chatInput.disabled = true;
    if (sendBtn) sendBtn.disabled = true;
    
    if (statusIndicator) {
      statusIndicator.className = 'status-indicator';
      statusIndicator.style.backgroundColor = '#f39c12';
      statusIndicator.style.boxShadow = '0 0 8px #f39c12';
    }
    if (statusText) statusText.textContent = 'AI助手 (捜査中...)';

    appendMessage('user', text);
    
    try {
      const apiKey = localStorage.getItem('gemini_api_key') || "";
      const durationSeconds = startTime ? Math.floor((Date.now() - startTime) / 1000) : 0;
      
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: chatHistory,
          unlocked_ids: Array.from(unlockedIds),
          apiKey: apiKey,
          stats: {
            turns: chatCount,
            duration: durationSeconds,
            failedAccusations: failedAccusations,
            suspectCloseness: suspectInterrogations,
            preTestAnswers: preTestAnswers
          }
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'サーバーエラーが発生しました。');
      }

      const resData = await response.json();

      if (isAccusation && !resData.detective_result) {
        failedAccusations++;
      }

      chatHistory.push({ role: 'user', text: text });
      chatHistory.push({ role: 'assistant', text: resData.message });

      await appendMessage('assistant', resData.message, true);

      if (resData.unlocked_info_details) {
        unlockEvidence(resData.unlocked_info_details);
      }

      if (resData.detective_result) {
        setTimeout(() => {
          showResultScreen(resData.detective_result, durationSeconds);
        }, 3000);
      }

    } catch (err) {
      console.error(err);
      // 世界観を崩さないエラーメッセージ（「助手」が含まれる場合はそのまま表示）
      const isAssistantMsg = err.message.includes('助手');
      const displayMsg = isAssistantMsg ? err.message : `【通信エラー】: ${err.message}`;
      appendMessage('system-message', displayMsg);
    } finally {
      chatInput.disabled = false;
      if (sendBtn) sendBtn.disabled = false;
      if (statusIndicator) {
        statusIndicator.className = 'status-indicator online';
        statusIndicator.style.backgroundColor = '';
        statusIndicator.style.boxShadow = '';
      }
      if (statusText) statusText.textContent = 'AI助手 (現場待機中)';
      chatInput.focus();
    }
  }

  // リザルト画面の描画
  function showResultScreen(result, durationSeconds) {
    if (resultDetectiveTitle) resultDetectiveTitle.textContent = result.detective_title;
    if (resultDetectiveEval) resultDetectiveEval.textContent = result.evaluation_text;
    
    setTimeout(() => {
      if (barObservation) barObservation.style.width = `${result.stats.observation}%`;
      if (barLogic) barLogic.style.width = `${result.stats.logic}%`;
      if (barInterrogation) barInterrogation.style.width = `${result.stats.interrogation}%`;
      if (barEfficiency) barEfficiency.style.width = `${result.stats.efficiency}%`;
      if (barPrudence) barPrudence.style.width = `${result.stats.prudence}%`;
    }, 100);

    if (valObservation) valObservation.textContent = result.stats.observation;
    if (valLogic) valLogic.textContent = result.stats.logic;
    if (valInterrogation) valInterrogation.textContent = result.stats.interrogation;
    if (valEfficiency) valEfficiency.textContent = result.stats.efficiency;
    if (valPrudence) valPrudence.textContent = result.stats.prudence;

    if (statTurns) statTurns.textContent = `${chatCount}回`;
    
    const minutes = Math.floor(durationSeconds / 60);
    const seconds = durationSeconds % 60;
    const formattedDuration = minutes > 0 ? `${minutes}分${seconds}秒` : `${seconds}秒`;
    
    if (statDuration) statDuration.textContent = formattedDuration;
    if (statFailed) statFailed.textContent = `${failedAccusations}回`;

    if (statTurnsCompare) {
      statTurnsCompare.textContent = chatCount <= 8 ? "平均: 14.2回 (上位10%！)" : chatCount <= 14 ? "平均: 14.2回 (平均並み)" : "平均: 14.2回 (迷走気味)";
    }
    if (statDurationCompare) {
      statDurationCompare.textContent = durationSeconds < 300 ? "平均: 8分45秒 (超快速！)" : "平均: 8分45秒";
    }
    if (statFailedCompare) {
      statFailedCompare.textContent = failedAccusations === 0 ? "平均: 0.8回 (ノーミス！)" : `平均: 0.8回`;
    }

    const textToShare = `【#AI安楽椅子探偵診断 結果】
事件: 美術室の消えた黄昏

■探偵称号: ${result.detective_title}
■捜査手数: ${chatCount}手
■解決時間: ${formattedDuration}
■告発ミス: ${failedAccusations}回

[能力値]
観察: ${result.stats.observation} | 論理: ${result.stats.logic} | 尋問: ${result.stats.interrogation} | 効率: ${result.stats.efficiency} | 慎重: ${result.stats.prudence}

「${result.evaluation_text.slice(0, 110)}...」
${window.location.origin}
#AI安楽椅子探偵`;

    if (shareText) {
      shareText.value = textToShare;
    }

    if (resultOverlay) {
      resultOverlay.style.display = 'block'; // block表示へ修正
    }
  }

  // イベントリスナー登録 (nullチェック付きで安全に登録)
  if (shareXBtn && shareText) {
    shareXBtn.addEventListener('click', () => {
      const text = shareText.value;
      const shareUrl = `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
      window.open(shareUrl, '_blank');
    });
  }

  if (copyShareBtn && shareText) {
    copyShareBtn.addEventListener('click', () => {
      shareText.select();
      document.execCommand('copy');
      alert('診断結果をクリップボードにコピーしました！');
    });
  }

  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      location.reload();
    });
  }

  if (sendBtn) {
    sendBtn.addEventListener('click', handleSend);
  }
  
  if (chatInput) {
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    });
  }

  if (solveBtn && solveModal) {
    solveBtn.addEventListener('click', () => {
      solveModal.style.display = 'flex';
    });
  }

  if (modalCancelBtn && solveModal) {
    modalCancelBtn.addEventListener('click', () => {
      solveModal.style.display = 'none';
    });
  }

  window.addEventListener('click', (e) => {
    if (solveModal && e.target === solveModal) {
      solveModal.style.display = 'none';
    }
  });

  if (modalSubmitBtn && accuseKiller && accuseMotive && accuseTrick && solveModal) {
    modalSubmitBtn.addEventListener('click', () => {
      const killerSelect = accuseKiller.value;
      const killerName = accuseKiller.options[accuseKiller.selectedIndex].text;
      const motive = accuseMotive.value.trim();
      const trick = accuseTrick.value.trim();

      if (!killerSelect || !motive || !trick) {
        alert('すべての項目を入力してください。');
        return;
      }

      const accusationMessage = `【告発】\n■犯人: ${killerName}\n■動機: ${motive}\n■トリックとピンセットの謎: ${trick}`;
      
      if (chatInput) {
        chatInput.value = accusationMessage;
      }
      solveModal.style.display = 'none';

      if (window.innerWidth <= 768 && boardPane && chatPane && tabBoardBtn && tabChatBtn) {
        boardPane.classList.remove('active');
        chatPane.classList.add('active');
        tabBoardBtn.classList.remove('active');
        tabChatBtn.classList.add('active');
        activeTab = 'chat';
      }

      accuseKiller.value = '';
      accuseMotive.value = '';
      accuseTrick.value = '';

      handleSend();
    });
  }

  // 初期化時の実行 (最初は非モバイルの可能性も考慮して安全に)
  initMobileTabs();
}

// すでにDOMの読み込みが完了している場合は即実行、そうでなければDOMContentLoadedイベントを待つ (リロードループの完全な回避)
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
