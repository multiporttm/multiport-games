// Shared global leaderboard widget for the handful of games that have one.
// A trophy button in the topbar (styled like the sound toggle) stays hidden
// until the player finishes a round, then opens a popup with the
// leaderboard and a "submit your name" form.
const Leaderboard = (function () {
  // Small built-in icons (this file runs on game pages that do not load js/icons.js).
  const SVG = (body) => '<svg width="1.15em" height="1.15em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-.2em">' + body + '</svg>';
  const ICON_CROWN = SVG('<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>');
  const ICON_TROPHY = SVG('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a2 2 0 0 0 0 4h3M16 6h3a2 2 0 0 1 0 4h-3M12 13v4M9 20h6M10 17h4"/>');
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  let overlay, modalBody;

  // Identifies this player so a resubmit updates their own row instead of
  // adding a duplicate: prefer the logged-in account, else a persistent
  // per-browser id stored in localStorage.
  function getOwnerId() {
    try {
      const session = localStorage.getItem('miniarcade_session');
      if (session) {
        const { username } = JSON.parse(session);
        if (username) return 'u:' + username;
      }
    } catch (e) {}
    try {
      let cid = localStorage.getItem('lb_client_id');
      if (!cid) {
        cid = (crypto.randomUUID ? crypto.randomUUID() : (Date.now() + '-' + Math.random().toString(36).slice(2)));
        localStorage.setItem('lb_client_id', cid);
      }
      return 'd:' + cid;
    } catch (e) {
      return 'd:anon';
    }
  }

  // The best score this player has already put on the board for a game
  // (remembered per game and per player id), or null if they never have.
  function bestKey(gameId) { return 'lb_best:' + gameId + ':' + getOwnerId(); }
  function getBest(gameId) {
    try {
      const v = localStorage.getItem(bestKey(gameId));
      return v === null ? null : Number(v);
    } catch (e) { return null; }
  }
  function setBest(gameId, score) {
    try { localStorage.setItem(bestKey(gameId), String(score)); } catch (e) {}
  }
  // Whether this player's board entry already carries the boss crown.
  function bossKey(gameId) { return 'lb_boss:' + gameId + ':' + getOwnerId(); }
  function getBossBeaten(gameId) {
    try { return localStorage.getItem(bossKey(gameId)) === '1'; } catch (e) { return false; }
  }
  function setBossBeaten(gameId) {
    try { localStorage.setItem(bossKey(gameId), '1'); } catch (e) {}
  }

  function getSavedName() {
    try {
      const session = localStorage.getItem('miniarcade_session');
      if (session) {
        const { username } = JSON.parse(session);
        if (username) return username;
      }
      return localStorage.getItem('lb_last_name') || '';
    } catch (e) {
      return '';
    }
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = el('div', 'lb-overlay');
    const modal = el('div', 'lb-modal');
    const closeBtn = el('button', 'lb-modal-close', '✕');
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.addEventListener('click', close);
    modal.appendChild(closeBtn);
    modalBody = el('div', 'lb-modal-body');
    modal.appendChild(modalBody);
    overlay.appendChild(modal);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    document.body.appendChild(overlay);
    return overlay;
  }

  function open() { ensureOverlay(); overlay.classList.add('open'); }
  function close() { if (overlay) overlay.classList.remove('open'); }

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
      if (s.boss) {
        const crown = el('span', 'lb-boss'); crown.innerHTML = ICON_CROWN;
        crown.title = I18N.t('lb_boss', 'Beat the boss');
        row.appendChild(crown);
      }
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

  function buildBody(gameId, pendingScore, meta) {
    const beatBoss = !!(meta && meta.boss);
    ensureOverlay();
    modalBody.innerHTML = '';
    { const h3 = el('h3', 'lb-heading'); h3.innerHTML = ICON_TROPHY + ' '; h3.appendChild(document.createTextNode(I18N.t('lb_title', 'Leaderboard'))); modalBody.appendChild(h3); }

    const list = el('ol', 'lb-list');

    if (pendingScore !== undefined) {
      const box = el('div', 'lb-submit');
      if (beatBoss) { const bn = el('p', 'lb-submit-label lb-boss-note'); bn.innerHTML = ICON_CROWN + ' '; bn.appendChild(document.createTextNode(I18N.t('lb_boss_beaten', 'You beat the boss!'))); box.appendChild(bn); }
      box.appendChild(el('p', 'lb-submit-label', I18N.t('lb_prompt', 'Submit your score to the leaderboard:')));

      const row = el('div', 'lb-submit-row');
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 20;
      input.className = 'lb-name-input';
      input.placeholder = I18N.t('lb_name_placeholder', 'Your name');
      input.value = getSavedName();
      // Keep every keystroke (notably Space) from also reaching the game's
      // own document-level key handlers, which would otherwise restart the
      // game while the player is just trying to type their name.
      input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') btn.click(); });
      input.addEventListener('keyup', (e) => e.stopPropagation());
      input.addEventListener('keypress', (e) => e.stopPropagation());
      row.appendChild(input);

      const btn = el('button', 'lb-submit-btn', I18N.t('lb_submit', 'Submit'));
      row.appendChild(btn);
      box.appendChild(row);

      const status = el('p', 'lb-submit-status');
      box.appendChild(status);
      modalBody.appendChild(box);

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
            body: JSON.stringify({ game: gameId, name, score: pendingScore, owner: getOwnerId(), boss: beatBoss }),
          });
          const data = await res.json();
          if (data.error) {
            status.textContent = data.error;
            btn.disabled = false;
            return;
          }
          try { localStorage.setItem('lb_last_name', name); } catch (e) {}
          renderRows(list, data.scores);
          if (data.improved === false) {
            // The board already holds a higher score for this player (for
            // example from another device); remember it so lower scores
            // stop prompting, and don't claim a new submission.
            setBest(gameId, data.best);
            if (beatBoss) setBossBeaten(gameId);
            box.innerHTML = '';
            box.appendChild(el('p', 'lb-submit-label',
              I18N.t('lb_not_higher', 'Your best on the leaderboard is already higher: ') + data.best));
            return;
          }
          // data.best is the player's best after this submit (the new score,
          // or their older higher one when only the boss crown was added).
          setBest(gameId, data.best);
          if (beatBoss) setBossBeaten(gameId);
          box.remove();
          if (typeof SFX !== 'undefined' && SFX.success) SFX.success();
        } catch (e) {
          status.textContent = I18N.t('lb_error', 'Could not submit score.');
          btn.disabled = false;
        }
      });

      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
    }

    modalBody.appendChild(list);
    fetchScores(gameId, list);
  }

  function mount(gameId) {
    if (document.getElementById('lb-toggle')) return;
    const sfxBtn = document.getElementById('sfx-toggle');
    if (!sfxBtn || !sfxBtn.parentNode) return;

    const btn = document.createElement('button');
    btn.id = 'lb-toggle';
    btn.className = 'sfx-toggle lb-toggle-btn';
    btn.innerHTML = ICON_TROPHY;
    btn.setAttribute('aria-label', 'Leaderboard');
    btn.hidden = true;
    btn.addEventListener('click', () => { buildBody(gameId); open(); });

    if (sfxBtn.parentElement.classList.contains('topbar-actions')) {
      sfxBtn.parentElement.insertBefore(btn, sfxBtn);
    } else {
      const wrap = el('div', 'topbar-actions');
      sfxBtn.parentNode.insertBefore(wrap, sfxBtn);
      wrap.appendChild(btn);
      wrap.appendChild(sfxBtn);
    }
  }

  // meta.boss === true marks a run in which the player beat the game's boss.
  function submit(gameId, score, meta) {
    mount(gameId);
    const btn = document.getElementById('lb-toggle');
    if (btn) btn.hidden = false;
    // Only offer to submit a score that beats what this player already has
    // on the board, or a first boss win (to earn the crown). Otherwise leave
    // the trophy button available to view the board.
    const best = getBest(gameId);
    const wantsCrown = !!(meta && meta.boss) && !getBossBeaten(gameId);
    if (best !== null && !(score > best) && !wantsCrown) return;
    buildBody(gameId, score, meta);
    open();
  }

  return { mount, submit };
})();
