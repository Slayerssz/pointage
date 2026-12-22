// Bandeau de mise à jour de l'application de bureau Pointage.
// Injecté dans la page par mise_a_jour.rs ; voir les explications là-bas.
//
// 22 décembre 2026 (demande d'AYOUB) : l'avis est en bas à GAUCHE, comme
// celui du site, et n'apparaît que lorsque la nouvelle version est prête :
// le téléchargement se fait en silence. Rien n'est jamais imposé :
// « Mettre à jour » ferme et rouvre Pointage, « Plus tard » le cache.
(function () {
  if (window.__pointageMaj) return;
  var ID = 'pointage-maj';
  var ACTION = 'https://maj-pointage.invalid/';
  var ICONE =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">' +
    '<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" fill="none" stroke="#34d399" ' +
    'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function style(el, s) { for (var k in s) el.style[k] = s[k]; return el; }
  function el(tag, s, texte) {
    var e = style(document.createElement(tag), s || {});
    if (texte != null) e.textContent = texte;
    return e;
  }
  function bouton(texte, action, principal) {
    var b = el('button', {
      font: 'inherit', fontSize: '13px', fontWeight: '600', cursor: 'pointer',
      borderRadius: '8px', padding: '8px 14px', border: '0',
      background: principal ? '#059669' : 'transparent',
      color: principal ? '#ffffff' : '#94a3b8'
    }, texte);
    b.type = 'button';
    b.addEventListener('mouseenter', function () { b.style.background = principal ? '#047857' : '#1e293b'; });
    b.addEventListener('mouseleave', function () { b.style.background = principal ? '#059669' : 'transparent'; });
    b.addEventListener('focus', function () { b.style.outline = '2px solid #34d399'; b.style.outlineOffset = '2px'; });
    b.addEventListener('blur', function () { b.style.outline = 'none'; });
    b.addEventListener('click', function () {
      b.disabled = true;
      window.location.href = ACTION + action;
    });
    return b;
  }

  window.__pointageMaj = function (d) {
    var boite = document.getElementById(ID);
    // Le téléchargement se fait en silence : l'avis n'apparaît qu'une fois
    // la mise à jour prête.
    if (!d || d.etat === 'rien' || d.etat === 'telechargement') { if (boite) boite.remove(); return; }
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', function () { window.__pointageMaj(d); });
      return;
    }
    var nouvelle = !boite;
    if (nouvelle) {
      boite = el('div', {
        position: 'fixed', left: '20px', bottom: '20px', zIndex: '2147483647',
        width: '340px', maxWidth: 'calc(100vw - 40px)', boxSizing: 'border-box',
        background: '#0f172a', color: '#e2e8f0', borderRadius: '14px',
        border: '1px solid rgba(52,211,153,.4)', padding: '16px 18px',
        boxShadow: '0 12px 32px rgba(15,23,42,.35), 0 2px 6px rgba(15,23,42,.25)',
        font: '14px/1.45 -apple-system, "Segoe UI", system-ui, sans-serif',
        textAlign: 'left', opacity: '0', transform: 'translateY(12px)',
        transition: 'opacity .25s ease, transform .25s ease'
      });
      boite.id = ID;
      boite.setAttribute('role', 'status');
      boite.setAttribute('aria-live', 'polite');
      document.body.appendChild(boite);
    }
    boite.textContent = '';
    // L'avis du site (nouveautés du site) est au même endroit : on se
    // pose au-dessus de lui s'il est affiché.
    var site = document.getElementById('pointage-maj-site');
    boite.style.bottom = site ? (20 + site.offsetHeight + 12) + 'px' : '20px';

    var tete = el('div', { display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' });
    var pastille = el('span', {
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      width: '32px', height: '32px', borderRadius: '9px', background: '#1e293b', flex: 'none'
    });
    pastille.innerHTML = ICONE;
    var titre = el('div', { fontWeight: '600', fontSize: '14.5px' });
    tete.appendChild(pastille);
    tete.appendChild(titre);
    boite.appendChild(tete);
    var texte = el('div', { color: '#94a3b8', fontSize: '13px', margin: '4px 0 0' });
    boite.appendChild(texte);

    var v = d.version || '';
    if (d.etat === 'pret') {
      titre.textContent = 'Une mise à jour est disponible';
      texte.textContent = 'Version ' + v + '. Enregistrez votre saisie en cours, puis cliquez sur « Mettre à jour » : Pointage se ferme et se rouvre tout seul avec la nouvelle version.';
    } else if (d.etat === 'installation') {
      titre.textContent = 'Mise à jour en cours…';
      texte.textContent = 'Pointage va se rouvrir tout seul dans quelques secondes.';
    } else if (d.etat === 'disponible') {
      titre.textContent = 'Une mise à jour est disponible';
      texte.textContent = 'La version ' + v + ' est disponible. Téléchargez-la puis remplacez l’application comme à la première installation.';
    } else if (d.etat === 'erreur') {
      titre.textContent = 'Mise à jour';
      texte.textContent = d.message || 'La mise à jour n’a pas abouti.';
    }

    var actions = el('div', { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '14px' });
    if (d.etat === 'pret') {
      actions.appendChild(bouton('Plus tard', 'plus-tard', false));
      actions.appendChild(bouton('Mettre à jour', 'redemarrer', true));
    } else if (d.etat === 'disponible') {
      actions.appendChild(bouton('Plus tard', 'plus-tard', false));
      actions.appendChild(bouton('Télécharger', 'telecharger', true));
    } else if (d.etat === 'erreur') {
      actions.appendChild(bouton('Fermer', 'fermer', false));
    }
    if (actions.childNodes.length) boite.appendChild(actions);

    if (nouvelle) {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          boite.style.opacity = '1';
          boite.style.transform = 'translateY(0)';
        });
      });
    }
  };
})();
