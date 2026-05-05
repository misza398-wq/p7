// verbs.js – odmiana czasowników
(function() {
  "use strict";

  function renderVerbsList(filter = '') {
    const cont = document.getElementById('verbsList');
    const verbos = window.verbos || [];
    const progress = window.AppProgress;
    if (!cont || !progress) return;

    const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'Custom'];
    function getWordKey(level, es) { return `${level}::${es}`; }

    const known = verbos.filter(v => {
      for (let l of LEVELS) {
        const key = getWordKey(l, v.infinitivo);
        const item = progress.items[key];
        if (item && item.esLevel > 0) return true;
      }
      return false;
    });

    const filtered = known.filter(v =>
      v.infinitivo.toLowerCase().includes(filter) ||
      v.traduccion.toLowerCase().includes(filter)
    );

    if (!filtered.length) {
      cont.innerHTML = '<p class="message">Brak poznanych czasowników.</p>';
      return;
    }

    cont.innerHTML = filtered.map(v => `
      <div class="verb-item">
        <div class="verb-summary">
          <span>${v.infinitivo} (${v.traduccion})</span>
          <span>▼</span>
        </div>
        <div class="verb-conjugation">
          <table class="conjugation-table">
            <tr><td>yo</td><td>${v.presente.yo}</td></tr>
            <tr><td>tú</td><td>${v.presente.tú}</td></tr>
            <tr><td>él</td><td>${v.presente.él}</td></tr>
            <tr><td>nosotros</td><td>${v.presente.nosotros}</td></tr>
            <tr><td>vosotros</td><td>${v.presente.vosotros}</td></tr>
            <tr><td>ellos</td><td>${v.presente.ellos}</td></tr>
          </table>
        </div>
      </div>
    `).join('');

    document.querySelectorAll('.verb-summary').forEach(s =>
      s.addEventListener('click', () =>
        s.closest('.verb-item').classList.toggle('expanded')
      )
    );
  }

  // Wyszukiwarka
  const searchInput = document.getElementById('verbSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', e => renderVerbsList(e.target.value));
  }

  window.renderVerbsList = renderVerbsList;
})();