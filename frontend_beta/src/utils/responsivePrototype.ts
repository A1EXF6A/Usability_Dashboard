/**
 * Inyecta una capa CSS + JS de compatibilidad responsive dentro del HTML de un prototipo
 * para garantizar que en Tablet (<= 820px) y Móvil (<= 520px):
 *  - No haya scroll horizontal en el body.
 *  - Cualquier sidebar lateral (<aside>, .sidebar, etc.) se colapse en un drawer con botón hamburguesa (☰).
 *  - Las tablas tengan scroll interno limpio.
 *  - Headers, grillas y tarjetas se adapten al ancho disponible.
 */
export function enhancePrototypeResponsiveHtml(rawHtml: string): string {
    if (!rawHtml || !rawHtml.trim()) return rawHtml

    const responsiveStyle = `
<style id="ihc-responsive-guard">
  html, body {
    max-width: 100% !important;
    overflow-x: hidden !important;
  }
  img, svg, canvas, video {
    max-width: 100%;
  }
  .ihc-table-scroll {
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  .ihc-menu-toggle-btn {
    display: none;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 40px;
    min-height: 40px;
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.45);
    background: #0f172a;
    color: #ffffff;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
    flex-shrink: 0;
    z-index: 10002;
  }
  .ihc-drawer-backdrop {
    display: none;
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.52);
    z-index: 9998;
  }
  .ihc-drawer-backdrop.is-open {
    display: block;
  }

  @media (max-width: 820px) {
    body {
      display: block !important;
      grid-template-columns: 1fr !important;
    }
    .ihc-layout-root {
      display: block !important;
      grid-template-columns: 1fr !important;
      width: 100% !important;
    }
    .ihc-responsive-sidebar {
      position: fixed !important;
      top: 0 !important;
      left: 0 !important;
      bottom: 0 !important;
      width: min(270px, 82vw) !important;
      max-width: 82vw !important;
      height: 100vh !important;
      z-index: 9999 !important;
      overflow-y: auto !important;
      transform: translateX(-105%) !important;
      transition: transform 0.25s ease !important;
      box-shadow: 4px 0 24px rgba(15, 23, 42, 0.35) !important;
    }
    .ihc-responsive-sidebar.ihc-sidebar-open {
      transform: translateX(0) !important;
    }
    .ihc-responsive-main,
    main,
    .main,
    .main-content,
    .content {
      margin-left: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      padding-left: 14px !important;
      padding-right: 14px !important;
    }
    .ihc-menu-toggle-btn {
      display: inline-flex !important;
    }
    header, .header, .topbar, .top-bar {
      flex-wrap: wrap !important;
      gap: 8px !important;
      padding-left: 14px !important;
      padding-right: 14px !important;
    }
  }

  @media (max-width: 520px) {
    .grid, .kpi-grid, .stats-grid, .cards-grid, .dashboard-grid, .metrics-grid, .form-grid, .form-row {
      grid-template-columns: 1fr !important;
    }
    h1 { font-size: 20px !important; }
    h2 { font-size: 17px !important; }
    header, .header, .topbar, .top-bar {
      padding: 10px 12px !important;
    }
    table {
      min-width: 520px;
    }
  }
</style>`

    const responsiveScript = `
<script id="ihc-responsive-guard-js">
(function() {
  function initResponsiveGuard() {
    // 1. Envolver tablas en contenedor con scroll horizontal limpio
    document.querySelectorAll('table').forEach(function(tbl) {
      if (tbl.parentElement && !tbl.parentElement.classList.contains('ihc-table-scroll')) {
        var wrap = document.createElement('div');
        wrap.className = 'ihc-table-scroll';
        tbl.parentNode.insertBefore(wrap, tbl);
        wrap.appendChild(tbl);
      }
    });

    // 2. Detectar sidebar lateral
    var sidebar = document.querySelector('aside, nav.sidebar, .sidebar, .sidenav, .side-nav, #sidebar');
    if (!sidebar) return;

    sidebar.classList.add('ihc-responsive-sidebar');
    if (sidebar.parentElement && sidebar.parentElement !== document.body) {
      sidebar.parentElement.classList.add('ihc-layout-root');
    }

    // Marcar contenedor principal hermano
    var mainEl = document.querySelector('main, .main, .main-content, .content');
    if (mainEl) mainEl.classList.add('ihc-responsive-main');

    // Crear backdrop
    var backdrop = document.querySelector('.ihc-drawer-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'ihc-drawer-backdrop';
      document.body.appendChild(backdrop);
    }

    function toggleMenu(forceState) {
      var open = typeof forceState === 'boolean' ? forceState : !sidebar.classList.contains('ihc-sidebar-open');
      sidebar.classList.toggle('ihc-sidebar-open', open);
      backdrop.classList.toggle('is-open', open);
    }

    backdrop.addEventListener('click', function() { toggleMenu(false); });

    // Cerrar drawer al seleccionar una opción del menú en móvil/tablet
    sidebar.querySelectorAll('a, button, li').forEach(function(item) {
      item.addEventListener('click', function() {
        if (window.innerWidth <= 820) toggleMenu(false);
      });
    });

    // Inyectar botón hamburguesa en header si no existe uno propio visible
    if (!document.querySelector('.ihc-menu-toggle-btn')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ihc-menu-toggle-btn';
      btn.setAttribute('aria-label', 'Abrir menú de navegación');
      btn.innerHTML = '&#9776;';
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        toggleMenu();
      });

      var header = document.querySelector('header, .header, .topbar, .top-bar');
      if (header) {
        header.insertBefore(btn, header.firstChild);
      } else {
        btn.style.position = 'fixed';
        btn.style.top = '10px';
        btn.style.left = '10px';
        document.body.insertBefore(btn, document.body.firstChild);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initResponsiveGuard);
  } else {
    initResponsiveGuard();
  }
})();
</script>`

    let result = rawHtml
    if (result.includes('</head>')) {
        result = result.replace('</head>', `${responsiveStyle}\n</head>`)
    } else {
        result = `${responsiveStyle}\n${result}`
    }

    if (result.includes('</body>')) {
        result = result.replace('</body>', `${responsiveScript}\n</body>`)
    } else {
        result = `${result}\n${responsiveScript}`
    }

    return result
}
