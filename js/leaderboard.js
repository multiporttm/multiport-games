// Shared global leaderboard widget for the handful of games that have one.
// Renders a panel after .game-instructions, fetches top scores, and offers
// a "submit score" flow that asks the player for a display name.
const Leaderboard = (function () {
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function renderRows(listEl, scores) {
    listEl.innerHTML = '';
    if (!scores || !scores.length) {
      listEl.appendChild(el('li', 'lb-empty', I18N.t('lb_empty', 'No scores yet — be the first!')));
      return;
    }
    scores.forEach((s, i) => {
      const row = el('li', 'lb-row');
      row.appendChild(el('span', 'lb-rank', '#' + (i + 1)));
      row.appendChild(el('span', 'lb-name', s.name));
      row.appendChild(el('span', 'lb-score', String(s.score)));
      listEl.appendChild(row);
    });
  }

  async function fetchScores(gameId, listEl) {
    try {
      const res = await fetch('/api/leaderboard?game=' + encodeURIComponent(gameId));
      const data = await res.json();
      renderRows(listEl, data.scores);
    } catch (e) {
      listEl.innerHTML = '';
      listEl.appendChild(el('li', 'lb-empty', I18N.t('lb_error', 'Could not load leaderboard.')));
    }
  }

  function mount(gameId) {
    const instructions = document.querySelector('.game-instructions');
    if (!instructions || !instructions.parentNode) return null;

    const panel = el('div', 'lb-panel');
    const heading = el('h3', 'lb-heading');
    heading.textContent = '🏆 ' + I18N.t('lb_title', 'Leaderboard');
    panel.appendChild(heading);
    const list = el('ol', 'lb-list');
    panel.appendChild(list);

    instructions.parentNode.insertBefore(panel, instructions.nextSibling);
    fetchScores(gameId, list);
    return list;
  }

  function submit(gameId, score) {
    const list = document.querySelector('.lb-list') || mount(gameId);
    if (!list) return;

    let box = document.querySelector('.lb-submit');
    if (box) box.remove();
    box = el('div', 'lb-submit');

    const label = el('p', 'lb-submit-label', I18N.t('lb_prompt', 'Submit your score to the leaderboard:'));
    box.appendChild(label);

    const row = el('div', 'lb-submit-row');
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 20;
    input.className = 'lb-name-input';
    input.placeholder = I18N.t('lb_name_placeholder', 'Your name');
    row.appendChild(input);

    const btn = el('button', 'lb-submit-btn', I18N.t('lb_submit', 'Submit'));
    row.appendChild(btn);
    box.appendChild(row);

    const status = el('p', 'lb-submit-status');
    box.appendChild(status);

    const panel = document.querySelector('.lb-panel');
    if (panel) panel.insertBefore(box, panel.firstChild.nextSibling);

    btn.addEventListener('click', async () => {
      const name = input.value.trim();
      if (!name) {
        status.textContent = I18N.t('lb_need_name', 'Please enter a name.');
        return;
      }
      btn.disabled = true;
      status.textContent = I18N.t('lb_submitting', 'Submitting...');
      try {
        const res = await fetch('/api/leaderboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ game: gameId, name, score }),
        });
        const data = await res.json();
        if (data.error) {
          status.textContent = data.error;
          btn.disabled = false;
          return;
        }
        renderRows(list, data.scores);
        box.remove();
        if (typeof SFX !== 'undefined' && SFX.success) SFX.success();
      } catch (e) {
        status.textContent = I18N.t('lb_error', 'Could not submit score.');
        btn.disabled = false;
      }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') btn.click();
    });
  }

  return { mount, submit };
})();
