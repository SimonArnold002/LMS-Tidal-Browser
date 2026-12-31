// TIDAL Browser: the TIDAL page inside Material (registered by Plugin.pm with Material 6.5.1's registerPluginJS; runs in
// Material's own window). A tap on TIDAL Browser (Apps, My Music, a pin), or on an album or a mood of its shelves on Material's
// Home (HomeExtras.pm), opens this page over Material's browse view; a tap on TIDAL itself still opens the TIDAL plugin's own
// menu. The page is a layout: every tile and row is the plugin's row as Material parses it, and every tap, play and item menu
// on it is Material's own (its click, itemAction and itemMenu). Every step of the page is one of Material's own: Material
// reads it, keeps it in its history, and its Back restores it with no read. It is drawn in a shadow root, so Material's styles
// and ours never meet; Material's colours and fonts reach it through its CSS variables. A Material without what this needs:
// nothing here acts, and TIDAL Browser's menu says why. Adapted from Qobuz Browser's page.
(function () {
  'use strict';

  // ------------------------------------------------------------------ Material's frame
  // The page's styles: page.css beside this file (the same version), loaded into the page's shadow root.
  var CSS_URL = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s && /page\.js(\?|$)/.test(s) ? s.replace(/page\.js(?=\?|$)/, 'page.css') : '/plugins/TidalBrowser/html/page/page.css';
  })();

  var view = null;      // Material's browse view
  var host = null;      // the page's element (its shadow root holds the page)
  var R = null;         // the page's root, in the shadow root
  var away = false;     // Material shows another of its pages over the menu (an artist, a playlist): the page waits
  var styled = false;   // its CSS is in
  var LONGPRESS = null; // Material's long-press directive (lib/longpress.js), for the page's back arrow as on Material's

  // TIDAL Browser's own menu (its app entry), not TIDAL's: TIDAL keeps its own menu.
  function isPageTop(command) {
    return !!command && Array.isArray(command.command) && command.command[0] === 'tidalbrowser' && command.command[1] === 'items' &&
      !(command.params || []).some(function (p) { return /^(item_id|search|part|artist|album|playlist|mix|mixes):/.test(p); });
  }
  // A tile of one of our Material Home shelves (HomeExtras.pm, tag TidalBrowserExtras<list>): the step the page opens on, an
  // album's own page or a mood's playlists; none for a mix (Material's own page, as every mix).
  function shelfStep(command, item) {
    var c = !!command && Array.isArray(command.command) && command.command[1] === 'items' && /^TidalBrowserExtras(albums|moods)$/.exec(command.command[0]);
    var id = c && (command.params || []).filter(function (p) { return /^item_id:\d+$/.test(p); })[0];
    if (!id) { return null; }
    if (c[1] === 'moods') {
      var l = { addr: { tag: c[0], id: id.slice(8), q: [], mat: item, ix: 0 }, title: item.title, kind: 'pl', of: 'explore' };
      return { tab: 'explore', page: 'list', list: l, sort: keptSort(l), own: true };
    }
    // the tile as Material listed it (its row's text and picture), made one of the page's own, named by its shelf
    var row = { text: item.title + '\n' + (item.subtitle || ''), icon: item.image, params: item.params, actions: item.actions, presetParams: item.presetParams, _tag: c[0], _q: [] };
    withMat([row], [item], null, false);
    var shelf = lmsOptions.home3rdPartyExtraLists.filter(function (x) { return x.id === '3rdparty_' + c[0]; })[0];
    return { page: 'release', rel: { it: tile(row), from: shelf.title }, own: true };
  }
  // The page's place: Material's browse area, its subtoolbar's top to its list's foot (on a phone both are fixed, outside
  // #browse-view's own box), followed as they move (queue pinned, phone pages, window size). Hidden when Material hides them.
  function browseArea() {
    var v = document.getElementById('browse-view');
    return [v.querySelector('.subtoolbar'), v.querySelector('.lms-list')];
  }
  var sized = false;
  function place() {
    if (!host) { return; }
    var a = browseArea(), t = a[0].getBoundingClientRect(), l = a[1].getBoundingClientRect();
    sized = !!(l.width && l.height);
    host.style.left = l.left + 'px';
    host.style.top = t.top + 'px';
    host.style.width = l.width + 'px';
    host.style.height = (l.bottom - t.top) + 'px';
    var on = sized && styled && !away && !npShown();
    host.style.display = on ? '' : 'none';
    if (on) { layout(); } else { closeChooser(); }
    searchBtn(on);
  }
  // Material's floating search button (its "Show search button" setting) over the page, as over its own views. In its
  // desktop layout Material's own button is over the page (see openPage). A phone's lies inside Material's list, a layer of
  // its own under the sub-toolbar the page covers, so no order shows it over the page: there the page puts a copy of
  // Material's button (its element as Material draws it, styled by Material) in front, and a tap on it is a tap on Material's.
  var fsb = null, fsbOf = '';
  function searchBtn(on) {
    var own = document.getElementById('browse-search-btn');
    var want = on && !!own && !store.state.desktopLayout;
    if (fsb && (!want || fsbOf !== own.outerHTML)) { fsb.remove(); fsb = null; }
    if (!want || fsb) { return; }
    fsbOf = own.outerHTML;
    fsb = own.cloneNode(true);
    fsb.removeAttribute('id');
    fsb.addEventListener('click', function () {
      var m = document.getElementById('browse-search-btn');
      if (m) { m.click(); }
    });
    document.querySelector('.application').appendChild(fsb);
  }
  // Material's Now Playing over the browse area: a computer's expanded Now Playing or its track information.
  // While either shows, the page steps aside; it is back as it was when they close. (A phone's are pages of their own:
  // the browse area is hidden then.)
  var np = null;
  function npShown() {
    if (!np) { np = componentNamed(view.$root, 'lms-now-playing'); }
    // read in this order so Vue tracks all three (a phone keeps info.show set after its Now Playing page is left)
    var large = !!np && !!(np.largeView || (np.info && np.info.show));
    return store.state.desktopLayout && large;
  }
  function componentNamed(vm, name) {
    for (var todo = [vm]; todo.length;) {
      var c = todo.shift();
      if (c.$options && c.$options.name === name) { return c; }
      todo = todo.concat(c.$children || []);
    }
    return null;
  }
  // Material's floating queue (a computer's, not pinned): over the page, as over its own browse view (the page is under
  // its level). A pinned queue lies beside the browse area, which the page follows.
  function floatingQueue() {
    var st = store.state, q = document.getElementById('queue-view');
    return q && st.desktopLayout && st.showQueue && !st.pinQueue ? q : null;
  }
  // The page's choosers keep left of it.
  function rightEdge() {
    var q = floatingQueue();
    return q ? Math.min(innerWidth, q.getBoundingClientRect().left || innerWidth - q.offsetWidth) : innerWidth;
  }
  var follow = new ResizeObserver(place);

  // The page opened over Material's browse area, on Home; start: the step a Home shelf's tile opens it on.
  function openPage(item, start) {
    if (host) { closePage(); }
    away = false;
    styled = false;
    host = document.createElement('div');
    host.className = 'tzp';
    // level 2 (measured in Material 6.5.1): over the browse view's own parts (a phone's subtoolbar 1), under its search button on a
    // desktop (2 too, but later in the page), its floating queue (3), the drawer's shade (5), the drawer (6), its menus, dialogs
    host.style.cssText = 'position:fixed; z-index:2; display:none;';
    var sr = host.attachShadow({ mode: 'open' });
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = CSS_URL;
    link.addEventListener('load', function () { styled = true; place(); });
    link.addEventListener('error', function () { styled = true; place(); });
    sr.appendChild(link);
    // on a phone or a tablet, Material's own file for its scroll bars there
    var bars = document.getElementById('scrollcss');
    if (bars) { sr.appendChild(bars.cloneNode()); }
    R = document.createElement('div');
    R.className = 'qroot';
    sr.appendChild(R);
    build(start ? { title: 'TIDAL Browser' } : item);   // a shelf's tile: the page is still TIDAL Browser's
    // inside Material's app element, which carries its theme (colours, Roboto); first in it, so what Material draws above
    // its browse view at the page's level is above the page too: its loading sign, its floating search button (desktop)
    var app = document.querySelector('.application');
    app.insertBefore(host, app.firstChild);
    browseArea().forEach(function (e) { follow.observe(e); });
    follow.observe(host);
    addEventListener('resize', place);
    reset();
    Object.assign(S, start);
    REC.set(item, S);
    place();
    // a shelf's tile is drawn from Material's read of it, when Material shows it (followMaterial)
    if (start) { frame(S.page); R.querySelector('.qmain').innerHTML = loading(); } else { render(); }
  }

  function closePage() {
    if (!host) { return; }
    // its menus leave Material's open menus, its back arrow Material's directive (its unbind, as Vue's on an element gone)
    closeChooser();
    var back = R && R.querySelector('.qback');
    if (back && back.longpress) { LONGPRESS.unbind(back); }
    follow.disconnect();
    removeEventListener('resize', place);
    host.remove();
    host = null;
    searchBtn(false);
    R = null;
    DRAWN = null;
  }

  // Material showing one of the page's steps: the page. Showing another page while a step is in its history (an album, a
  // playlist opened from the page): the page waits, as it was. Anything else (Back out of it, Home, a search): it closes.
  function followMaterial(current) {
    if (!host) { return; }
    var rec = REC.get(current);
    if (rec) {
      looks();
      if (away) { away = false; closeChooser(); place(); }
      if (rec !== DRAWN) { enter(rec); }
      return;
    }
    var kept = (view.history || []).some(function (h) { return h && REC.has(h.current); });
    if (kept) {
      away = true;
      closeChooser();
      place();
    } else {
      closePage();
    }
  }
  function shown() { return !!host && !away && host.style.display !== 'none'; }
  // Material's grey card: the item Material is loading (its fetchingItem), as on its own lists
  // Material greys by id within its one list; the page's rows come from several reads whose ids repeat (Home's rows
  // each number theirs from 0), so the row greyed is the one Material is loading: the item its fetchItems took (a step's
  // copy of a row: that row).
  var FETCH = null, SRC = new WeakMap();
  function grey() {
    if (!R) { return; }
    var f = view.fetchingItem, id = f && typeof f === 'object' ? f.id : f;
    mark('lact', id !== undefined && FETCH && FETCH.id === id ? SRC.get(FETCH) || FETCH : null);
  }
  // The page's tiles and rows of one of Material's items.
  function elsOf(mat) {
    return [].slice.call(R.querySelectorAll('.qmain [data-r]')).filter(function (e) { var a = itemAt(e); return a && a.mat === mat; });
  }
  // A grey card (its class) moved to an item; no item: taken off.
  function mark(cls, mat) {
    R.querySelectorAll('.' + cls).forEach(function (e) { e.classList.remove(cls); });
    if (mat) { elsOf(mat).forEach(function (e) { e.classList.add(cls); }); }
  }

  // Material's browse view: its fetchItems opens a menu, its goBack goes back. Wrapped for TIDAL Browser's menu and for the
  // page's own steps only; anything else passes as it is.
  function hook() {
    var el = document.getElementById('browse-view'), v = el && el.__vue__;
    if (!v || !el.querySelector('.subtoolbar') || !el.querySelector('.lms-list') || !document.querySelector('.application') ||
        ['fetchItems', 'goBack', 'refreshList', '$watch', 'click', 'itemAction', 'itemMenu', 'nextReqId', 'calcSizes',
          'allowShuffle', 'entry', 'buildCommand', 'backBtnPressed', 'homeBtnPressed', 'showHistory'].some(function (f) { return typeof v[f] !== 'function'; }) ||
        typeof ResizeObserver !== 'function' || typeof HTMLElement.prototype.attachShadow !== 'function' ||
        typeof lmsCommand !== 'function' || typeof bus !== 'object' || typeof store !== 'object' ||
        typeof store.commit !== 'function' || !(store.state.visibleMenus instanceof Set) ||
        !(typeof Vue === 'function' && Vue.options && Vue.options.directives && Vue.options.directives.longpress)) {
      return false;
    }
    view = v;
    LONGPRESS = Vue.options.directives.longpress;
    var fetchItems = v.fetchItems, goBack = v.goBack, itemAction = v.itemAction;
    // Material's Show image on a row of the page's own reads: the page's gallery (see gallery()); its search-within key: the
    // page's (openWithin); anything else, Material's.
    v.itemAction = function (act, item) {
      try {
        if (act === SHOW_IMAGE_ACTION && gallery(item)) { return; }
        if (act === SEARCH_LIST_ACTION && shown()) { openWithin(); return; }
      } catch (e) { }
      return itemAction.apply(this, arguments);
    };
    // The favourites row in Material's menu (favAct): sent as Material sends the one in More (its doTextClick)
    var customAction = v.itemCustomAction;
    v.itemCustomAction = function (act) { return act.row ? v.doTextClick(act.row) : customAction.apply(this, arguments); };
    v.fetchItems = function (command, item) {
      var args = arguments;
      try {
        // (a second tap while Material is still fetching is dropped by Material: no page for it either)
        if (v.fetchingItem === undefined) {
          FETCH = item;
          var start = REC.has(item) ? null : shelfStep(command, item);   // (a step of the open page's own is never a new page)
          if (start || isPageTop(command)) { openPage(item, start); }
          // a shelf's album is read by its id, as every album of the page: its place in the shelf may have changed since
          if (start && start.rel) { args = [{ command: ['tidalbrowser', 'items'], params: ['menu:tidalbrowser', 'album:' + tidalId(start.rel.it)] }, item]; }
        }
      } catch (e) { }
      return fetchItems.apply(this, args);
    };
    // Material's Back (browseGoBack; Esc, a phone's back and the page's back arrow all come to it): a load first (it stops
    // it); then its search within (searchActive 2: closed, and that is all): the page's open field (TIDAL's search, search
    // within) closes, and that is all; else Material's own Back.
    v.goBack = function () {
      try {
        if (v.fetchingItem === undefined && shown() && closeField()) { return; }
      } catch (e) { }
      return goBack.apply(this, arguments);
    };
    // Material's Esc or a phone's back with a menu open (main.js handleEsc): each of its menus closes; the page's too
    bus.$on('closeMenu', function () { try { if (R) { closeChooser(); } } catch (e) { } });
    // Material's Page Up and Page Down (browse-page.js, its 'keyboard' event and conditions): the page scrolled, as its list is
    bus.$on('keyboard', function (key, mod) {
      if (store.state.openDialogs.length > 0 || menuOpen() || (!store.state.desktopLayout && store.state.page !== 'browse')) { return; }
      if (mod || (key !== 'pageup' && key !== 'pagedown') || !shown()) { return; }
      var b = scroller();
      b.scrollBy(0, key === 'pageup' ? -b.clientHeight : b.clientHeight);
    });
    // Vuetify's click-outside for the page's menu (outside), on Material's app element as Vuetify puts it
    (document.querySelector('[data-app]') || document.body).addEventListener('click', function (e) { try { outside(e); } catch (x) { } }, true);
    // Material's read of one of the page's steps (its fetchItems or refreshList): the page keeps a copy of its rows
    // before Material's parse rewrites them (its title, subtitle, image), each with the item Material made of it, and draws
    // the step from them. Material loads browse-resp.js and browse-functions.js (its item menu) after the window's load
    // event, in either order, and reads no step before them, so both are wrapped once both are there.
    (function wrapParse() {
      if (typeof window.parseBrowseResp !== 'function' || typeof window.browseItemMenu !== 'function') { setTimeout(wrapParse, 200); return; }
      // Material's item menu (a ⋮, a right click, a song's tap all come to it) on a row TIDAL can keep as a favourite: opened once
      // the TIDAL plugin's Add or Remove row is read, a load like Material's others (reading; its menu is placed by its
      // height as it opens, so an entry can't join later); its menu already open: Material's, which closes it
      var itemMenu = window.browseItemMenu;
      window.browseItemMenu = function (v, item) {
        var self = this, args = arguments;
        if (!canFav(item) || !regOf(item) || (v.menu.show && v.menu.item && v.menu.item.id === item.id)) { return itemMenu.apply(self, args); }
        reading(item, favRow(item), function (row) { FAV = { item: item, row: row }; itemMenu.apply(self, args); });
      };
      var parse = window.parseBrowseResp;
      window.parseBrowseResp = function (data, parent) {
        var rec = null, rows = null;
        try { if (parent && REC.has(parent) && data && data.result) { rec = REC.get(parent); rows = copyRows(data.result); } } catch (e) { }
        var resp = parse.apply(this, arguments);
        // A favourite added or removed (the menu's row, or the one in More): Collection's lists count it, or lose it
        try { var go = parent.actions.go; if (R && go.cmd[0] === 'tidal_action' && /^(add|remove)$/.test(go.cmd[1])) { favChanged(go.params, go.cmd[1] === 'add'); } } catch (e) { }
        try { if (rec) { got(rec, data, rows, resp); if (rec === S && rec.next) { changed(rec); } } } catch (e) { }
        return resp;
      };
    })();
    // Material's item menu on one of the page's items (its ⋮, a right click, a track's tap): the item on
    // Material's grey card while it shows, as on Material's own list
    v.$watch(function () { return v.menu && v.menu.show ? v.menu.item : null; }, function (item) {
      try {
        if (!R) { return; }
        mark('mact', item);
        menuActs(item);
      } catch (e) { }
    });
    v.$watch('current', function (current) {
      try { followMaterial(current); } catch (e) { }
    });
    // Material's load ended without Material moving (a Back stopped it, or a text row's load failed): 'current' stays as it
    // was, so the page follows Material here (a page opened on the tap closes).
    v.$watch('fetchingItem', function (f) {
      try { grey(); if (f === undefined) { if (S) { S.next = null; } followMaterial(v.current); } } catch (e) { }
    });
    v.$root.$watch(function () {
      var st = store.state;
      // read always, so Vue tracks them; the last four: Material's floating search button as Material draws it
      return [npShown(), st.darkUi, st.desktopLayout, st.showQueue, st.pinQueue, v.browseSearch, v.searchActive, v.darkSearchIcon, st.keyboardControl].join('|');
    }, function () {
      v.$nextTick(function () { try { place(); } catch (e) { } });   // after Material has drawn its button
    });
    return true;
  }

  // ------------------------------------------------------------------ Material's helpers
  function tr(s) {
    var a = arguments;
    if (typeof i18n === 'function') { return i18n.apply(null, a); }
    return String(s).replace(/%(\d)/g, function (m, n) { return a[n] === undefined ? m : a[n]; });
  }
  function playerId() { return store.state.player ? store.state.player.id : ''; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function mi(name) { return '<span class="mi">' + name + '</span>'; }
  // Material's svg icon, painted by paintSvgs.
  function svgi(name) { return '<span class="svgi" data-svg="' + name + '"></span>'; }
  // A button's name (in Material's language), read out and shown pointed at.
  function named(name) { return ' aria-label="' + esc(name) + '" title="' + esc(name) + '"'; }
  function touch() { return document.body.classList.contains('msk-is-touch'); }
  function dark() { return store.state.darkUi !== false; }

  // ------------------------------------------------------------------ the plugin's lists
  // A row's address: its menu (tag), its item_id (an artist carries it in its go action) and, of our own menu, the list it
  // is in (q: a part of Home, an artist, the saved mixes), for the page's reads of it; and its Material item (mat, ix: its place in its list), for Material's acts on it.
  function rowId(x) {
    if (x.params && x.params.item_id !== undefined) { return String(x.params.item_id); }
    var g = x.actions && x.actions.go && x.actions.go.params;
    return g && g.item_id !== undefined ? String(g.item_id) : null;
  }
  function at(x) {
    var id = x && rowId(x);
    return id ? { tag: x._tag, id: id, q: x._q, mat: x._mat, ix: x._ix, hover: !!x._hover } : null;
  }
  // Material's hover buttons for a list (its view.hoverBtns): Home, a mouse (goHome); any other list (handleListResponse,
  // browse-functions.js), a mouse and a list whose first item is one of its standard items (not a genre or a year), or
  // whose parse found something in it to play (allowHoverBtns); in party mode never on a list of its standard items other
  // than tracks. Its tiles' and rows' hover buttons, Show image too, are drawn only where its list has them.
  function hoverList(resp) {
    var it = (resp && resp.items) || [];
    if (IS_MOBILE || !it.length) { return false; }
    if (queryParams.party && undefined !== it[0].stdItem && [STD_ITEM_TRACK, STD_ITEM_ALBUM_TRACK, STD_ITEM_PLAYLIST_TRACK, STD_ITEM_REMOTE_PLAYLIST_TRACK].indexOf(it[0].stdItem) < 0) { return false; }
    return (undefined !== it[0].stdItem && it[0].stdItem !== STD_ITEM_GENRE && it[0].stdItem !== STD_ITEM_WORK_GENRE && it[0].stdItem !== STD_ITEM_YEAR) ||
      (it.length > 1 && !!it[0].header && undefined !== it[1].stdItem && it[1].stdItem !== STD_ITEM_GENRE && it[1].stdItem !== STD_ITEM_YEAR) ||
      !!resp.allowHoverBtns;
  }
  function hov(a) { return !!(a && a.hover); }
  // A read of the plugin's menu (tag, q, item_id), n rows (none: all): each with the item Material makes of it (withMat). The step's own
  // read (Material's, LMS_BATCH_SIZE rows) is the step's: no second read of it.
  function items(tag, q, id, n) {
    n = n || LMS_BATCH_SIZE;
    if (n === LMS_BATCH_SIZE && S && S.raw && S.tag === tag && S.rid === (id || '') && String(S.rq) === String(q)) { return Promise.resolve(S.raw); }
    var cmd = [tag, 'items', 0, n, 'menu:1'];
    if (id) { cmd.push('item_id:' + id); }
    cmd = cmd.concat(q);
    return lmsCommand(playerId(), cmd).then(function (x) {
      var data = (x && x.data) || {}, r = data.result || {}, rows = copyRows(r);
      return pageRows(r, rows, parseBrowseResp(data, { id: 'tidalbrowser.read' }, view.options), tag, q);
    });
  }
  // The list a row opens, read by the row's address (at), n rows (none: all).
  function itemsOf(a, n) { return items(a.tag, a.q, a.id, n); }
  // An answer's rows, copied before Material's parse rewrites them.
  function copyRows(r) { return JSON.parse(JSON.stringify(r.item_loop || [])); }
  // An answer (r) as the page keeps it: its copied rows, each with its list and the item Material's parse (resp) made of it.
  function pageRows(r, rows, resp, tag, q) {
    withMat(rows, r.item_loop || [], resp && resp.baseActions, hoverList(resp));
    rows.forEach(function (x) { x._tag = tag; x._q = q; });
    return { count: r.count || 0, rows: rows, window: r.window || {} };
  }
  // Each row's Material item (mats: the rows as Material's parse left them; its click, itemAction and itemMenu act on it):
  // with its read's base actions where it has none of its own, as SlimBrowse means them and as Material's Home gives its
  // rows from other lists (its own way, topExtra, is Home's alone); without Material's Select (the page has no select
  // mode). (Their custom actions: menuActs, as Material's menu opens on one.)
  function withMat(rows, mats, base, hover) {
    rows.forEach(function (x, i) {
      x._hover = !!hover;
      var m = mats[i];
      if (!m || typeof m !== 'object') { return; }
      var a = Object.assign({}, m.actions || {});
      for (var k in base || {}) { if (k !== 'parentParams' && !a[k] && !(k === 'go' && a.do)) { a[k] = base[k]; } }
      byId(a, m);
      x._mat = Object.assign({}, m, { actions: a, menu: (m.menu || []).filter(function (n) { return n !== SELECT_ACTION; }) });
      if (canFav(x._mat) && x._mat.menu.indexOf(CUSTOM_ACTIONS) < 0) { x._mat.menu.splice(x._mat.menu.indexOf(MORE_ACTION), 0, CUSTOM_ACTIONS); }   // where Material puts it
      x._ix = i;
    });
  }
  // An album, a playlist, an artist or a mix opened by its id, through our own menu, and a song or a mix played by its id, as the
  // TIDAL plugin plays an album: a row's place in its list may have changed since it was read (a favourite removed).
  function byId(a, m) {
    var mix = /^tidal:\/\/mix:(.+)/.exec(m.presetParams && m.presetParams.favorites_url);
    var p = mix ? { type: 'mix', id: mix[1] } : a.more && a.more.cmd && a.more.cmd[0] === 'tidal_info' && a.more.params;
    if (!p) { return; }
    if (p.type !== 'track') {
      a.go = { cmd: ['tidalbrowser', 'items'], params: { menu: 'tidalbrowser' } };
      a.go.params[p.type] = p.id;
      if (p.type === 'artist') { a.go.params.item_id = '0'; }   // (its menu is under our one row for it)
      if (!mix) { return; }
    }
    [['play', 'play'], ['add', 'add'], ['add-hold', 'insert']].forEach(function (x) {
      a[x[0]] = Object.assign({}, a[x[0]], { cmd: [mix ? 'tidalbrowser' : 'tidal_browse', 'playlist', x[1]], params: mix ? a.go.params : { menu: 1, type: 'track', id: p.id }, itemsParams: undefined });
    });
  }
  // Material's read of a step: its rows (rows: copied before Material's parse), each with Material's own item for it.
  function got(rec, data, rows, resp) {
    var c = data.params && data.params[1] || [], r = data.result;
    var id = c.filter(function (x) { return /^item_id:/.test(x); })[0], entry = isPageTop({ command: c, params: c }) || c.some(function (x) { return /^search:/.test(x); });
    rec.rq = c.filter(function (x) { return /^(part|artist|album|mixes):/.test(x); });
    rec.raw = pageRows(r, rows, resp, c[0], rec.rq);
    rec.tag = c[0];
    rec.rid = entry ? null : id ? id.slice(8) : '';   // the app entry's own read is not a list of TIDAL's; a typed search's is its step's alone
  }
  // The reads made for a step, kept with it (S.reads) as Material keeps the step in its history: Back draws it again with
  // no read; a step opened anew reads anew. once: a read made once and kept in box under k; a failed one is not kept.
  function once(box, k, make) {
    if (!box[k]) {
      var p = box[k] = make();
      p.catch(function () { if (box[k] === p) { delete box[k]; } });
    }
    return box[k];
  }
  function kept(k, make) { return once(S.reads || (S.reads = {}), k, make); }

  // A row's picture, as Material's list sets it (browse-resp.js): resolveImage on the row's icon at the list size, then
  // mapIcon by the command's tag. The plugin's own pictures come out as the plugin sent them; its generic menu icons
  // Material draws as its own icons, where the page draws its placeholder. A grid tile draws it as Material's grid does
  // (gridImageSize: toggleBrowseImageSize to the grid size); a list row, a cover and Show image as it is.
  function matRow(row) {
    var i = { icon: row.icon, 'icon-id': row['icon-id'], presetParams: row.presetParams };
    i.image = resolveImage(i.icon ? i.icon : i['icon-id'], undefined, LMS_LIST_IMAGE_SIZE);
    mapIcon(i, row._tag);
    return i;
  }
  function matImage(row) {
    if (!row) { return ''; }
    var i = matRow(row);
    return i.imapped ? '' : (i.image || '');
  }
  // A track's row, as Material reads one: LMS marks it goAction playControl instead of play where the player's "don't let a
  // tap replace the queue" setting is on (XMLBrowser's defeatDestructiveTouchToPlay, by the queue's state).
  function isTrack(x) { return x.style === 'itemplay' || x.goAction === 'play' || x.goAction === 'playControl'; }
  // What a row is, by the plugin's own row: a track; an artist, an album (the type its item menu asks for); any other list it
  // can play (a playlist, a mix). In Explore: a genre (a menu of its own lists), a mood (a list of playlists).
  function kindOf(x) {
    var more = x.actions && x.actions.more && x.actions.more.params, type = more && more.type;
    return isTrack(x) ? 'track' : type === 'artist' ? 'round' : type === 'album' ? 'album' : x.type === 'outline' ? 'genre' : x.type === 'link' ? 'mood' : 'pl';
  }
  // An item's id at TIDAL.
  function tidalId(it) { return it.addr.mat.actions.more.params.id; }
  // "Title\nArtist" -> a tile
  function tile(row) {
    var t = String(row.text || '').split('\n');
    return { title: t[0] || '', sub: t.slice(1).join(' · '), image: matImage(row), kind: kindOf(row), playable: canPlay(row._mat), addr: at(row),
      hires: (((row.actions || {}).more || {}).params || {}).hires ? '<span class="hires">Hi-Res</span>' : '' };   // (Plugin.pm's markHiRes)
  }
  // A list's items; the plugin's own text rows (its "Empty") are not items. all: TIDAL's "View all", the first row of a
  // section that has more than it shows (its picture is the plugin's own icon); it opens the whole list.
  function listOf(r) {
    var rows = r.rows.filter(function (x) { return x.style !== 'itemNoAction' && x.type !== 'text' && x.type !== 'textarea'; });
    var all = rows.length && rows[0].type === 'link' && /MTL_svg_tidal/.test(rows[0].icon) ? at(rows.shift()) : null;
    return { all: all, count: r.count - (r.rows.length - rows.length), items: rows.map(tile) };
  }
  function readList(addr, n) {
    var own = S.page === 'coll' || (S.page === 'list' && S.list.of === 'coll');
    return kept(['list', addr.tag, addr.q, addr.id, n].join(' '), function () { return itemsOf(addr, n).then(listOf).then(function (d) { if (own) { FAVS.push(d); } return d; }); });
  }
  // FAVS: Collection's lists as read. A removed favourite goes from them, an added one is only counted; not read again: LMS answers before TIDAL has removed it.
  var FAVS = [];
  function favChanged(p, added) {
    var is = function (x, k) { var m = x && x.addr.mat.actions.more; return !!m && String(m.params[k]) === String(p[k]); };
    FAVS.forEach(function (d) { if (is(d.items[0], 'type')) { d.count += added ? 1 : -1; if (!added) { d.items = d.items.filter(function (x) { return !is(x, 'id'); }); } } });
    if (S.page === 'coll' || (S.page === 'list' && S.list.of === 'coll')) { render(scroller().scrollTop); }
  }

  // ------------------------------------------------------------------ Material's acts on the page's items
  // A play, a tap, an item menu: Material's own (its itemAction, click and itemMenu) on the row's Material item, with its
  // checks (one load at a time, its floating queue, an open menu), its shuffle setting, its messages and Now Playing.
  // (A play of a menu row whose item_id is in its go action alone, an artist's Top Tracks: Material's play needs it in its params.)
  function act(addr, name, ev) {
    if (!addr || !addr.mat) { return; }
    var a = { play: PLAY_ACTION, insert: INSERT_ACTION, add: ADD_ACTION, shuffle: PLAY_SHUFFLE_ACTION, image: SHOW_IMAGE_ACTION }[name], m = addr.mat;
    if (a !== SHOW_IMAGE_ACTION && !(m.params && m.params.item_id !== undefined)) { m = Object.assign({}, m, { params: Object.assign({}, m.params, { item_id: addr.id }) }); }
    view.itemAction(a, m, addr.ix || 0, ev);
  }
  // Material's checks on a tap on a row (browseClick), for a row the page opens itself (TIDAL's page): its floating queue shown
  // is closed, a load or an open menu leaves the step be.
  function tapWaits() {
    var st = store.state;
    if (st.desktopLayout && !st.pinQueue && st.showQueue) { store.commit('setShowQueue', false); return true; }
    if (view.fetchingItem !== undefined) { return true; }
    if (view.menu.show) { view.menu.show = false; return true; }
    return menuOpen();
  }
  function itemMenu(addr, ev) {
    if (!addr || !addr.mat) { return; }
    // Material's ⋮ on the item its menu is open for (by id) closes it; another of the page's rows with that id (another
    // read's) has it closed first, so Material opens it there, as on its own lists (whose ids never repeat)
    var m = view.menu;
    if (m && m.show && m.item && m.item !== addr.mat && m.item.id === addr.mat.id) { m.show = false; }
    view.itemMenu(addr.mat, addr.ix || 0, ev);
  }
  // Material's Show image: its gallery of the pictures in its own list for the step (view.items), from the item (by id),
  // its play buttons acting on that list by position. A row of the page's own reads isn't in it (Home): the page opens
  // Material's gallery on the row's own list (its panel), from the row, without the play buttons (they would act on
  // Material's list). A row Material holds (a list's): Material's.
  function gallery(item) {
    if (!shown() || !item || !item.image) { return false; }
    if ((view.items || []).some(function (x) { return x && x.id === item.id && x.title === item.title; })) { return false; }
    var rows = [], at = -1, el = elsOf(item).pop();   // the last: the latest release is in the Albums row too
    if (!el) { return false; }
    var panel = el.closest('.panel');   // no panel (a page's own title): its picture alone
    (panel ? [].slice.call(panel.querySelectorAll('[data-r]')) : [el]).forEach(function (e) {
      var a = itemAt(e), x = a && a.mat;
      if (!x || !x.image || rows.indexOf(x) >= 0) { return; }
      if (x === item) { at = rows.length; }
      rows.push(x);
    });
    if (at < 0) { return false; }
    var images = rows.map(function (x) {
      return { url: x.image + (x.image.startsWith('material/playlists/') ? '&full=1' : ''), title: x.title + (x.subtitle === undefined ? '' : SEPARATOR + x.subtitle), index: undefined };
    });
    bus.$emit('dlg.open', 'gallery', images, at, false, undefined, 0);
    return true;
  }
  // A tap: Material's click on the row. next: the page's step it opens (a list, an album, an artist); none: Material's
  // own (a playlist's or a mix's page, a track's menu or its play on a second tap). The tapped item greys until Material
  // shows the step, or its load ends (followMaterial).
  function tap(addr, next, ev) {
    if (!addr || !addr.mat || !R) { return; }
    // a copy for the step: the row's own item is never a step's (Material's menu and plays act on it as they are)
    var m = next ? Object.assign({}, addr.mat) : addr.mat;
    if (next) { REC.set(m, stepRec(next)); SRC.set(m, addr.mat); }
    view.click(m, addr.ix || 0, ev || {});
  }

  // A read made on a tap (an album's artist, by its id), as Material's own load of a step: its loading sign, one at a time,
  // stopped by its Back.
  function reading(item, read, then) {
    if (view.fetchingItem !== undefined) { return; }
    var my = view.nextReqId();
    FETCH = item;
    view.fetchingItem = item.id;
    read.then(function (a) {
      if (my !== view.reqId) { return; }
      view.fetchingItem = undefined;
      then(a);
    }).catch(function (e) { if (my === view.reqId) { view.fetchingItem = undefined; } logAndShowError(e); });
  }

  // ------------------------------------------------------------------ the page's state and its steps
  // S: the step on view. Each step's own record (its tab, Home's part, list, search within, sort, scroll) rides on the item
  // Material opened it with (REC), so Material's history holds it and its Back brings it back.
  var S = null, REC = new WeakMap(), DRAWN = null;
  function reset() { S = { tab: 'home', page: 'home', part: 'you', q: '', sort: '', list: null, rel: null, art: null, search: '', info: false, text: '', top: 0 }; }
  function body() { return R.querySelector('.qb'); }
  // What scrolls the lists on view: on a wide album or artist, its own list (a biography: its text, but in a low window); else the page.
  function scroller() {
    var l = R.querySelector('.qroot:not(.low) .qmain .rlist.bio .rtext') || R.querySelector('.qmain .rlist');
    return l && l.scrollHeight > l.clientHeight + 1 ? l : body();
  }
  // A step's record: the step on view's (its tab, Home's part), what the step opens, no reads yet; the step on view keeps its
  // scroll for Back.
  function stepRec(next) {
    S.top = scroller().scrollTop;
    return Object.assign({}, S, { q: '', info: false, text: '', facts: null, top: 0, raw: null, tag: null, rid: null, reads: null, secs: null, next: null, own: true }, next);
  }
  // Material shows one of the page's steps: drawn at its own scroll.
  function enter(rec) {
    S = rec;
    render(rec.top || 0);
  }
  // The command of a tab: Home's part is our own list; the others are found in the plugin's top menu.
  function tabCmd(s) {
    return s.tab === 'home' ? { command: ['tidalbrowser', 'items'], params: ['menu:tidalbrowser', 'part:' + s.part] } : { command: ['tidal', 'items'], params: ['menu:tidal'] };
  }

  // ------------------------------------------------------------------ the page
  var TITLE = 'TIDAL';   // the bar's title
  var TABS = [['home', 'Home'], ['explore', 'Explore'], ['coll', 'Collection']], PARTS = [['you', 'For You'], ['staff', 'Staff Picks']];
  function build(item) {
    TITLE = item && item.title || 'TIDAL';
    R.innerHTML =
      '<div class="qtop"><button class="ib qback" type="button"' + named(tr('Go back')) + '>' +
        '<span class="mi' + (typeof IS_APPLE !== 'undefined' && IS_APPLE ? ' apple-back' : '') + '">' + (typeof BACK_ARROW === 'string' ? BACK_ARROW : 'arrow_back') + '</span></button>' +
        '<button class="ib qhome" type="button" hidden' + named(tr('Go home')) + '>' + mi('home') + '</button>' +
        '<span class="qtt"></span>' +
        // TIDAL's search on every step: its icon (a tap opens the field)
        '<div class="qsearch"><button class="ib qsopen" type="button"' + named(tr('Search TIDAL')) + '>' + mi('search') + '</button>' +
          '<label class="qfield">' + mi('search') + '<input type="search" enterkeyhint="search" placeholder="' + esc(tr('Search TIDAL')) + '" aria-label="' + esc(tr('Search TIDAL')) + '">' +
          '<button class="ib clr" type="button" aria-label="' + esc(tr('Clear')) + '">' + mi('close') + '</button></label></div>' +
        '<div class="qxt"></div></div>' +
      '<header class="qhead"><span class="qlogo" role="img" aria-label="TIDAL"></span></header>' +
      '<div class="qbar">' +
        '<div class="qfilter"><button class="pick gpick" type="button" aria-haspopup="listbox" aria-expanded="false">' +
          '<span class="mi gi0">filter_list</span><span class="pt"></span>' + mi('arrow_drop_down') + '</button></div>' +
        '<nav class="qtabs" role="tablist">' +
          TABS.map(function (x) { return '<button class="qtab" role="tab" type="button" data-tab="' + x[0] + '">' + esc(tr(x[1])) + '</button>'; }).join('') + '</nav>' +
      '</div>' +
      '<div class="qb"><main class="qmain"></main></div>' +
      '<div class="qmenu" role="listbox" hidden></div>';
    bind();
    // Material's back button (browse-page.js): its long-press directive (v-longpress:stop) calling its backBtnPressed (a
    // press: Back; held 500ms: Home; neither while a menu is open); on iOS a plain click, backBtnPressed(false)
    var back = R.querySelector('.qback');
    if (typeof IS_IOS !== 'undefined' && IS_IOS) { back.addEventListener('click', function () { view.backBtnPressed(false); }); }
    else { LONGPRESS.bind(back, { value: view.backBtnPressed, arg: 'stop', expression: 'backBtnPressed' }, { context: view }); }
  }

  // The page's look follows Material's: its theme, touch, round covers.
  function looks() {
    R.classList.toggle('dark', dark());
    R.classList.toggle('touch', touch());
    R.classList.toggle('square', store.state.roundCovers === false);
    homeBtn();
  }
  // Material's home button: on a page two or more deep, the page's own steps counted as Material's pages are.
  function homeBtn() { R.querySelector('.qhome').hidden = !(view.homeButton && (view.history || []).length > 1); }
  // The page's own widths, as classes, and its tiles' size; more or fewer tiles fit a row: drawn again.
  var lastW = 0;
  function layout(drawing) {
    if (!R) { return; }
    looks();
    var W = R.clientWidth, H = R.clientHeight - R.querySelector('.qtop').offsetHeight;
    R.classList.toggle('narrow', W < 720);
    R.classList.toggle('mid', W >= 720 && W < 1100);
    R.classList.toggle('wide', W >= 600 && H > 0 && W / H >= 1.25);
    sizeTiles();
    sizeRel();
    if (W !== lastW) {
      var n = ROWMAX;
      lastW = W;
      if (rowMax() !== n && !drawing && (S.page === S.tab || S.page === 'search' || S.page === 'menu')) { render(body().scrollTop); }
    }
  }

  // ---- tile sizes: Material's own (browse-page.js layoutGrid, its calcSizes called). A tile grows 5px at a time while the
  // preferred columns (4; 3 for Home on a phone) still fit the page's width, up to a cap set by the window's width.
  // Home's rows are Material's Home rows; a list's grid is a plugin's album grid (its standard caps).
  function matTile(home) {
    var W = innerWidth, listWidth = R.clientWidth - ((IS_MOBILE ? 0 : getScrollBarSize()) + JUMP_LIST_WIDTH + 4 + 4);   // Material: scroll bar, jump list, left + right padding
    var small = home && W <= 440;
    var max = small ? (W > 340 ? 140 : 100) : W > 3500 ? (home ? 230 : 268) : W > 2500 ? (home ? 185 : 218) : W > 1750 ? (home ? 165 : 188) : (home ? 140 : 163);
    var grid = { grid: { type: small ? GRID_ICON_ONLY_ONLY : GRID_STANDARD } };
    function calc(q, adjust) { return view.$options.methods.calcSizes.call(grid, q, listWidth, max, adjust); }
    var sz;
    for (var i = small ? 3 : 4; i >= 1; --i) { sz = calc(i, 0); if (sz.mc >= i) { break; } }
    if (sz.nc === 1) { var alt = calc(2, 2 * GRID_STEP); if (alt.nc > sz.nc) { sz = alt; } }
    // ih: Material's tile height (calcSizes' h, its grid.ih)
    return { w: sz.w, h: sz.h - 5, ih: sz.h };
  }
  function sizeTiles() {
    var h = matTile(true), g = matTile(false);
    R.style.setProperty('--rw', h.w + 'px');
    R.style.setProperty('--rh', h.h + 'px');
    R.style.setProperty('--gw', g.w + 'px');
    R.style.setProperty('--gh', g.h + 'px');
    // Material's Play shuffled over a tile only where its tile is 180px tall or more (grid.ih >= 180): a row's tiles, a grid's
    R.classList.toggle('noshuf-r', h.ih < 180);
    R.classList.toggle('noshuf-g', g.ih < 180);
  }
  // How many tiles a row shows and reads: Material's numScrollItems, as its Home rows and search strips ask it (on the browse
  // view). More opens the rest.
  var ROWMAX = 10;
  function rowMax() {
    return (ROWMAX = numScrollItems(view, document.getElementById('browse-view')));
  }

  // A row's length on the page, by its kind: songs five, the rest rowMax().
  function shelfSize(kind) { return kind === 'track' ? 5 : rowMax(); }

  // ---- pieces of the page
  // Every tile and track row is kept here by its data-r, for its menu and its buttons.
  var REG = [];
  // Material's hover buttons on what can be played (browse-page.js, its grid tile and its list row, for the row's Material
  // item m): Append (its allowAdd; not where kiosk mode hides it), Play next (its allowInsert; not in party mode, nor where
  // kiosk mode hides it), Play shuffled (its allowShuffle; on a tile only where Material's tile is 180px tall or more:
  // sizeTiles), Play (not in party mode, nor where kiosk mode hides it); their titles Material's, their pictures its own
  // (its svgIcon: over a cover and on a row of its long-list layout always its dark pair, on a list row the theme's).
  function hoverSrc(name, list) {
    var d = !list || dark();
    return '/material/svg/' + name + '?c=' + (d ? LMS_DARK_SVG : LMS_LIGHT_SVG) + '&c2=' + (d ? '333' : 'eee') + '&r=' + LMS_MATERIAL_REVISION;
  }
  function kioskHides(act) { return !!LMS_KIOSK_MODE && HIDE_FOR_KIOSK.has(act); }
  function hoverHtml(m, list) {
    if (!m) { return ''; }
    var party = !!queryParams.party;
    return [[ADD_ACTION, 'add', 'other-btn', 'hover-add', !kioskHides(ADD_ACTION) && view.allowAdd(m)],
      [INSERT_ACTION, 'insert', 'other-btn', 'hover-playnext', !party && !kioskHides(INSERT_ACTION) && view.allowInsert(m)],
      [PLAY_SHUFFLE_ACTION, 'shuffle', 'other-btn shuf', 'hover-shuffle', view.allowShuffle(m)],
      [PLAY_ACTION, 'play', 'main-btn', 'hover-play', !party && !kioskHides(PLAY_ACTION)]]
      .filter(function (b) { return b[4]; }).map(function (b) {
        return '<img class="' + b[2] + '" data-act="' + b[1] + '" alt="" title="' + esc(ACTIONS[b[0]].title) + '" src="' + hoverSrc(b[3], list) + '">';
      }).join('');
  }
  // Material's play buttons for a step, its toolbar's (browse-page.js; browse-functions.js handleListResponse): none in
  // party mode (its toolbar actions emptied); Play and Append each not where kiosk mode hides it; Play shuffled where its
  // allowShuffle has it. A tap on one does nothing while a menu is open (browseHeaderAction: click).
  function playPills(m) {
    if (!m || queryParams.party) { return ''; }
    return (kioskHides(PLAY_ACTION) ? '' : pillHtml('data-pl="play"', mi('play_circle_outline'), 'Play', 'Play now')) +
      (view.allowShuffle(m) ? pillHtml('data-pl="shuffle"', svgi('play-shuffle'), 'Shuffle', 'Play shuffled') : '') +
      (kioskHides(ADD_ACTION) ? '' : pillHtml('data-pl="add"', mi('add_circle_outline'), 'Append', 'Append to queue')) +
      pillHtml('data-pl="insert"', svgi('playnext'), 'Next', 'Play next');
  }
  // A pill: what a tap on it is found by (attr), its icon, its word, its title.
  function pillHtml(attr, icon, word, title) {
    return '<button class="pill" type="button" ' + attr + (title ? ' title="' + esc(tr(title)) + '"' : '') + '>' + icon + '<span>' + esc(tr(word)) + '</span></button>';
  }
  // Material's Show image on a tile with a picture (its grid tile's other hover button, at the cover's foot)
  function imageBtn(it) {
    return it.image && hov(it.addr) ? '<span class="gbtns gimg"><img class="other-btn" data-act="image" alt="" title="' + esc(ACTIONS[SHOW_IMAGE_ACTION].title) + '" src="' + hoverSrc('hover-expand', false) + '"></span>' : '';
  }
  // Material's custom actions in its menu on one of the page's items. Material's view holds one list, its read's (the
  // step's); the page's items come from several reads, so as the menu opens on one the list is that item's, by Material's
  // own rule (browse-resp.js: the app's own "<command>-<type>" category where one is defined, else "online-<type>"), and
  // the step's comes back as the menu closes.
  function regOf(mat) { return REG.filter(function (x) { return x && x.addr && x.addr.mat === mat; })[0] || null; }
  function matActs(tag, type, m) {
    var cat = tag + '-' + type, own = (customActions && cat in customActions) || (pluginCustomActions && cat in pluginCustomActions);
    return getCustomActions(own ? cat : 'online-' + type, false, m.presetParams ? m.presetParams.favorites_url : undefined, true) || [];
  }
  // TIDAL favourites, among those custom actions: an album, artist, playlist or song whose More is the TIDAL plugin's own.
  function canFav(m) { var a = m && m.actions && m.actions.more; return !!(a && a.cmd && a.cmd[0] === 'tidal_info' && m.menu && m.menu.indexOf(MORE_ACTION) >= 0); }
  // The TIDAL plugin's Add or Remove row for it, the first of its More; null when the read fails.
  function favRow(m) {
    var p = m.actions.more.params;
    return items('tidal_info', ['type:' + p.type, 'id:' + p.id], '', 1).then(function (r) {
      return r.rows.filter(function (x) { return x.actions && x.actions.go && x.actions.go.cmd[0] === 'tidal_action'; })[0] || null;
    }, function () { return null; });
  }
  // That row as a custom action: its words; row: what its tap sends (the step stays: no nextWindow)
  function favAct(row) { return { title: row.text, icon: 'favorite', row: { id: 'fav', title: row.text, actions: { go: { cmd: row.actions.go.cmd, params: row.actions.go.params } } } }; }
  // ACTS: the list Material's open menu shows; FAV: the favourites row of the item the menu opens on
  var ACTS = null, FAV = null;
  function menuActs(item) {
    if (ACTS) { if (view.itemCustomActions === ACTS.list) { view.itemCustomActions = ACTS.base; } ACTS = null; }
    if (!item || !R || !item.menu || item.menu.indexOf(CUSTOM_ACTIONS) < 0) { return; }
    var it = regOf(item);
    if (!it) { return; }
    ACTS = { base: view.itemCustomActions, list: matActs(it.addr.tag, it.kind === 'round' ? 'artist' : it.kind === 'track' ? 'track' : 'album', item).slice() };   // a copy: Material's own list is never changed
    if (FAV && FAV.item === item && FAV.row) { ACTS.list.push(favAct(FAV.row)); }
    view.itemCustomActions = ACTS.list;
  }
  // Material's own rules for an item's buttons (browse-page.js): its ⋮ where the item has a menu, its play buttons where
  // the menu starts with Play
  function hasMenu(m) { return !!m && ((m.stdItem !== undefined && m.stdItem <= STD_ITEM_MAX) || !!(m.menu && m.menu.length)); }
  function canPlay(m) { return !!m && ((m.stdItem !== undefined && m.stdItem <= STD_ITEM_MAX) || !!(m.menu && (m.menu[0] === PLAY_ACTION || m.menu[0] === PLAY_ALL_ACTION))); }
  function menuBtn(it) {
    return hasMenu(it.addr && it.addr.mat) ? '<button class="ib tmenu" type="button" aria-label="Menu">' + mi('more_vert') + '</button>' : '';
  }
  // A list row's play buttons (a mouse). long: as rowHtml's.
  function rowBtns(it, long) {
    return it.playable && hov(it.addr) ? '<span class="lbtns">' + hoverHtml(it.addr.mat, !long) + '</span>' : '';
  }
  var PH = { round: 'person', pl: 'queue_music', album: 'album', track: 'music_note', genre: 'category', mood: 'celebration' };
  // An item's picture (src: at another size), its kind's icon where it has none. lazy: loaded as it comes into view.
  function picHtml(it, lazy, src) {
    return it.image ? '<img alt=""' + (lazy ? ' loading="lazy"' : '') + ' src="' + esc(src || it.image) + '" onerror="this.src=DEFAULT_COVER">' : '<span class="ph mi">' + PH[it.kind] + '</span>';
  }
  // An item as one of Material's list rows: its cover small, the title and subtitle, the hover buttons (a mouse), the ⋮.
  // long: a row of the step's own list where Material draws that list in its long-list layout (useRecyclerForLists: more
  // than 100 rows), whose row buttons have its pictures over a cover (the dark pair) whatever the theme
  function rowHtml(it, long) {
    var r = REG.push(it) - 1;
    return '<div class="trk' + (it.kind === 'round' ? ' round' : '') + '" data-r="' + r + '">' +
      picHtml(it, true) +
      '<span class="tx"><span class="t hr"><span>' + esc(it.title) + '</span>' + it.hires + '</span>' +
      (it.sub ? '<span class="s">' + esc(it.sub) + '</span>' : '') + '</span>' +
      rowBtns(it, long) + menuBtn(it) + '</div>';
  }
  function tileHtml(it) {
    var r = REG.push(it) - 1, cls = it.kind === 'round' ? 'gi round' : 'gi';
    return '<div class="' + cls + '" data-r="' + r + '"><div class="cov">' +
      picHtml(it, true, it.image && toggleBrowseImageSize(it.image, true)) +
      (it.playable && hov(it.addr) ? '<span class="gbtns">' + hoverHtml(it.addr.mat, false) + '</span>' : '') + imageBtn(it) + it.hires + '</div>' +
      '<span class="git">' + esc(it.title) + '</span>' + (it.sub ? '<span class="gis">' + esc(it.sub) + '</span>' : '') +
      menuBtn(it) + '</div>';
  }
  function head(title, count, more, icon) {
    return '<div class="ghdr"><span class="hico">' + (icon ? mi(icon) : '') + '</span><span class="gt">' + esc(title) + '</span>' +
      (count ? '<span class="n">' + count + '</span>' : '') + '<span class="grow"></span>' +
      (more ? '<button class="more" type="button" data-more="' + esc(more.key) + '">' + esc(tr('More')) + '</button>' : '') + '</div>';
  }
  // Material's row: its first rowMax() tiles (songs: the first five), its icon what the first one is; More when the list holds
  // more: TIDAL's own View all (its count is known only once opened, so none is shown), else the section itself. menu:
  // its More always there, opening this menu (Explore's New, Recommended...).
  var MORE = [];   // what each More opens (a list page)
  function shelfHtml(title, a, d, menu) {
    if (!d.items.length) { return ''; }
    var first = d.items[0].kind, kind = d.items.every(function (x) { return x.kind === first; }) ? first : 'mixed', shown = d.items.slice(0, shelfSize(kind));
    var more = menu || d.all || d.count > shown.length ? { key: String(MORE.push({ addr: menu || d.all || a, page: menu ? 'menu' : 'list', title: title, kind: kind, of: S.page === 'artist' ? 'artist' : S.page === 'search' ? '' : S.tab }) - 1) } : null;
    return '<section class="panel">' + head(title, d.all ? 0 : d.count, more, PH[first]) +
      (kind === 'track' ? '<div class="tracks">' + shown.map(function (x) { return rowHtml(x); }).join('') + '</div>' : '<div class="scroller">' + shown.map(tileHtml).join('') + '</div>') + '</section>';
  }
  // A row read only when it comes into view, as Material reads a list only when it is opened: its heading and Material's
  // dots until then. LAZY: what each placeholder reads (cleared with each drawing); settle() watches the new ones.
  var LAZY = [], seen = null;
  function lazyHtml(title, load) {
    return '<section class="panel lazy" data-lazy="' + (LAZY.push(load) - 1) + '">' + head(title, 0) + loading() + '</section>';
  }
  function lazyIn(es) {
    es.forEach(function (e) {
      var p = e.target, load = LAZY[p.dataset.lazy];
      if (!e.isIntersecting || !p.isConnected) { return; }
      seen.unobserve(p);
      if (!load) { return; }
      // drawn into its row while the row is still on the page (another step or a redraw replaced it: nothing to draw into)
      load().then(function (html) {
        if (!p.isConnected) { return; }
        var box = document.createElement('div');
        box.innerHTML = html;
        p.replaceWith.apply(p, [].slice.call(box.childNodes));
        settle();
      }).catch(function (x) { if (p.isConnected) { p.querySelector('.loading').outerHTML = failHtml(x); } });
    });
  }
  // A line of text in a list's place: Material's dots, a failure, nothing to show (none: nothing search within matches).
  function note(text) { return '<div class="loading">' + esc(text) + '</div>'; }
  function loading() { return note('…'); }
  function failHtml(e) { return note(e && e.message || e); }
  function none() { return note(S.q ? tr("Nothing matches '%1'", S.q) : tr('None')); }

  // A menu's lists as rows, each read when it comes into view; a step that has read one (Back to it) draws it at once, so it
  // stands where it was scrolled. from: which list a row shows, where the row is itself a menu (its More opens the menu).
  function rowsHtml(rows, from) {
    var my = S, n = rowMax() + 1, secs = S.secs || (S.secs = {});   // one more than shown: a View all is the first row
    return rows.map(function (x) {
      var a = at(x), title = String(x.text), key = n + ' ' + a.id, draw = function () { return shelfHtml(title, a, secs[key], from && a); };
      if (secs[key]) { return draw(); }
      return lazyHtml(title, function () { return (from ? from(a) : Promise.resolve(a)).then(function (l) { return readList(l, n); }).then(function (d) { secs[key] = d; return my === S ? draw() : ''; }); });
    }).join('');
  }
  // ---- Home: the rows of the part on view, named by TIDAL
  function home() {
    var q = ['part:' + S.part];
    return kept('home', function () { return items('tidalbrowser', q); }).then(function (r) {
      var rows = r.rows.filter(at);
      return rows.length ? rowsHtml(rows) : note(r.window.textarea || (r.rows.length ? r.rows[0].text : tr('None')));   // TIDAL's own word for it (not signed in)
    });
  }

  // The rows of the TIDAL plugin's top menu (the read of Explore and Collection), told by their pictures: their words are in the
  // server's language. TIDAL's own word where it gives none (not signed in).
  function topRows(names) {
    return items('tidal', []).then(function (r) {
      if (!at(r.rows[0])) { throw new Error(r.window.textarea); }
      return names.map(function (n) { return r.rows.filter(function (x) { return x.icon.indexOf('/' + n) >= 0; })[0]; });
    });
  }
  // ---- Explore: Genres, Moods, then each of Featured's rows (New, Recommended...) as its albums, its first list where it has none.
  function explore() {
    return topRows(['genres', 'moods', 'featured', 'albums']).then(function (t) {
      var f = at(t[2]);
      return kept('featured', function () { return itemsOf(f); }).then(function (r) {
        return rowsHtml(t.slice(0, 2)) + rowsHtml(r.rows.filter(at), function (a) {
          return itemsOf(a).then(function (m) { return at(m.rows.filter(function (x) { return x.text === t[3].text; })[0] || m.rows[0]); });
        });
      });
    });
  }
  // A genre's or a Featured row's own menu: its Playlists, Albums, Songs, each a row.
  function menuPage() {
    return itemsOf(S.list.addr).then(function (r) { return rowsHtml(r.rows); });
  }
  // ---- Collection: what the account has saved, its mixes from our own menu, all read first: a list with nothing in it is
  // left out.
  function collection() {
    var mixes = kept('mixes', function () { return items('tidalbrowser', ['mixes:1'], '', 1); });
    return Promise.all([mixes, topRows(['playlists', 'albums', 'playall', 'artists'])]).then(function (r) {
      var t = r[0].rows.concat(r[1]);
      return Promise.all(t.map(function (x) { return readList(at(x), rowMax() + 1); })).then(function (d) {
        return t.map(function (x, i) { return shelfHtml(x.text, at(x), d[i]); }).join('') || none();
      });
    });
  }

  // ---- A search's results: the plugin's Everything, its first row, which holds all the others: TIDAL's top hit, then a list
  // each of playlists, artists, albums and songs (the rows with no item menu of their own), in its order.
  function searchPage() {
    var all = at(S.raw.rows[0]);
    return kept('search', function () { return itemsOf(all); }).then(function (r) {
      var rows = r.rows.filter(at), hit = rows.filter(function (x) { return x.actions && x.actions.more; });
      return rows.length ? shelfHtml(tr('Top hit'), null, { items: hit.map(tile), count: 0 }) + rowsHtml(rows.filter(function (x) { return hit.indexOf(x) < 0; })) : none();
    });
  }

  // ---- A list on its own page (a row's More): search within (as you type), the sort, Material's Toggle view; its items as a
  // grid (songs: a list). Its name and count are in the bar's title.
  var SORTN = { tidal: "TIDAL's order", alpha: 'Alphabetically', artist: 'By artist and album' };
  var CUR = null;   // the list on view: { d, sorts, songs }
  function listSorts(l) { return l.kind === 'album' || l.kind === 'track' ? ['tidal', 'alpha', 'artist'] : ['tidal', 'alpha']; }
  // The sort kept for each section of a tab, by its name (albums, songs, playlists alike), an artist's for every artist, none for a
  // search's results, as Material keeps its own (commandAlbumSortKey); read when a list is opened (its getAlbumSort).
  function sortKey(l) { return 'tidalbrowser-sort-' + l.of + '-' + l.title; }
  function keptSort(l) { return l.of ? getLocalStorageVal(sortKey(l), 'tidal') : 'tidal'; }
  function listPage() {
    return readList(S.list.addr, LMS_BATCH_SIZE).then(function (d) {
      CUR = { d: d, sorts: listSorts(S.list), songs: S.list.kind === 'track' };
      if (CUR.sorts.indexOf(S.sort) < 0) { S.sort = CUR.sorts[0]; }
      return '<div class="xbody">' + xbody() + '</div>';
    });
  }
  // The tools of a list, an album or an artist: the ⋮ that holds them, and the field its Search within opens.
  function withinHtml() {
    return '<label class="qfield within">' + svgi('text-search') + '<input type="search" placeholder="' + esc(tr('Search within')) + '" aria-label="' + esc(tr('Search within')) + '" value="' + esc(S.q) + '">' +
      '<button class="ib wclr" type="button" aria-label="' + esc(tr('Clear')) + '"' + (S.q ? '' : ' hidden') + '>' + mi('close') + '</button></label>';
  }
  function toolsHtml() { return CUR || S.page === 'release' || S.page === 'artist' ? withinHtml() + xmoreBtn() : ''; }
  function xmoreBtn() {
    return '<button class="pick ib xmore" type="button" aria-haspopup="menu" aria-expanded="false"' + named(tr('More')) + '>' + mi('more_vert') + '</button>';
  }
  // Material's grid or list for the list on view: its own setting for the step (browseHandleListResponse sets it, per list
  // with "grid per view", else one for all), changed as its Toggle view changes it (changeLayout's setting; its list
  // under the page is not redrawn).
  function gridOn() { return !!view.grid.use; }
  function setGrid(on) {
    view.grid.use = on;
    if (store.state.gridPerView) { setUseGrid(gridCommand(view), on, view.current); } else { setLocalStorageVal('grid', on); }
    redrawX();
    body().scrollTop = 0;
  }
  function sorted(list) {
    var by = {
      artist: function (a, b) { return a.sub.localeCompare(b.sub, undefined, { sensitivity: 'base' }) || a.title.localeCompare(b.title); },
      alpha: function (a, b) { return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }); }
    }[S.sort];
    return by ? list.slice().sort(by) : list;
  }
  // Search within: Material's matching (its search-list's: the words as typed, in an item's title, subtitle or album)
  function matches(it) {
    var q = S.q.trim().replace(/\s+/g, ' ').toLowerCase();
    return !q || searchListHasStr(it.addr && it.addr.mat ? it.addr.mat : { title: it.title, subtitle: it.sub }, q);
  }
  function xbody() {
    var list = sorted(CUR.d.items.filter(matches));
    if (!list.length) { return none(); }
    return '<section class="panel">' + (CUR.songs || !gridOn() ? '<div class="tracks">' + list.map(function (x) { return rowHtml(x, view.useRecyclerForLists); }).join('') + '</div>'
      : '<div class="agrid">' + list.map(tileHtml).join('') + '</div>') + '</section>';
  }
  // search within, the sort or the view changed
  function redrawX() {
    var b = R.querySelector('.qmain .xbody');
    if (!b || !CUR) { return; }
    REG = [];   // every row of a list is in its body: the ones before go
    fill(b, xbody());
    markClear();
  }
  // the words of search within changed: a list, an album's tracks, or an artist's rows
  function qChanged() {
    if (S.page !== 'release' && S.page !== 'artist') { redrawX(); return; }
    markClear();
    if (S.info) { toggleInfo(); return; }
    if (S.page === 'artist') { artFilter(); return; }
    fill(R.querySelector('.qmain .rlist'), relMain());
  }
  // Search within's ✕: there while it holds words.
  function markClear() {
    var c = R.querySelector('.wclr');
    if (c) { c.hidden = !S.q; }
  }
  // ---- The release view: an album opened from a tile: the cover and its facts, Material's pills (Play, Shuffle, Append, Next)
  // under the cover, the tracks; the ⓘ after the pills (its review) swaps the tracks for it. Wide (a
  // computer, a tablet on its side): the cover at the left, the tracks at the right on one screen; upright: the cover
  // centred, the tracks under it.
  var REL = null;   // the album on view: { it, tracks }
  // A genre: its menu; a mood: its playlists.
  function openExplore(it, ev) { openList({ addr: it.addr, page: it.kind === 'genre' ? 'menu' : 'list', title: it.title, kind: 'pl', of: S.tab }, ev); }
  // A list opened on its own page, in the sort kept for it, an artist's on the words searched within.
  function openList(l, ev) { tap(l.addr, { page: l.page, list: l, sort: keptSort(l), q: S.page === 'artist' && !S.info ? S.q : '' }, ev); }
  // An album's title in the bar is the section it was opened from (its row's name, a list's, the artist's latest release)
  function openRelease(it, from, ev) { tap(it.addr, { page: 'release', rel: { it: it, from: from } }, ev); }
  function sectionOf(el) {
    var g = el.closest('.panel') && el.closest('.panel').querySelector('.ghdr .gt'), l = el.closest('.rlatest');
    return g ? g.textContent : l ? l.querySelector('.rlab').textContent : stepName(S);
  }
  function release() {
    var rel = S.rel, id = tidalId(rel.it);
    return items('tidalbrowser', ['album:' + id]).then(function (r) {
      REL = { it: rel.it, tracks: listOf(r).items };
      beside(albumFacts(id).catch(function () { return {}; }), function (f) {   // (failed: the tracks and format, known without it)
        R.querySelector('.rinfo').innerHTML = relFacts(f);
        sizeRel();
      });
      return relHtml();
    });
  }
  // A read the step on view doesn't wait for: put in when it comes, unless another step is on view by then or it failed.
  function beside(read, then) {
    var my = S;
    read.then(function (x) { if (R && my === S) { then(x); } }).catch(function () { });
  }
  // What the plugin's own menu on an album tells (its rows: Artist, Year, Length, URL): told apart by what they hold. Kept on
  // the album's own step, also when another is on view as they come.
  function albumFacts(id) {
    var my = S;
    return kept('facts', function () {
      return items('tidal_info', ['type:album', 'id:' + id]).then(function (r) {
        var f = {};
        r.rows.forEach(function (x) {
          var t = String(x.text || ''), go = x.actions && x.actions.go && x.actions.go.params, m;
          if (go && go.type === 'artist') { f.artist = go.id; }
          else if ((m = /https?:.+$/.exec(t))) { f.url = m[0]; }
          else if ((m = /\d+:\d\d$/.exec(t))) { f.length = m[0]; }
          else if ((m = / \d{4}$/.exec(t))) { f.year = m[0].trim(); }
        });
        my.facts = f;
        return f;
      });
    });
  }
  // TIDAL's text for an album (review:<id>) or an artist (bio:<id>), from our own menu; '' when it has none, or
  // when TIDAL failed (the TIDAL plugin's answer is the same): so read on each tap, not kept, as Material's Information.
  function tidalText(q) {
    return items('tidalbrowser', [q], '', 1).then(function (r) { return String(r.window.textarea || ''); });
  }
  // ⓘ: its text read on the tap, as Material's Information button reads its own (currentAction, fetchItems), then shown.
  function openInfo() {
    if (S.info) { toggleInfo(); return; }
    var art = S.page === 'artist', it = (art ? S.art : S.rel).it;
    reading({ id: view.current.id }, tidalText((art ? 'bio:' : 'review:') + tidalId(it)), function (text) { S.text = text; toggleInfo(); });
  }
  // An album's or an artist's own pieces: its ⓘ (Review, Biography), an album's title's line (with its ⋮), the text ⓘ shows and the
  // Close at its foot.
  function infoName() { return S.page === 'artist' ? tr('Biography') : tr('Review'); }
  function infoBtn() {
    return '<button class="pill rinfo-btn" type="button" aria-pressed="' + S.info + '"' + named(infoName()) + '>' + mi('info_outline') + '</button>';
  }
  function titleHtml(it) {
    return '<div class="rtl" data-r="' + (REG.push(it) - 1) + '"><h2 class="rt">' + esc(it.title) + '</h2>' + menuBtn(it) + '</div>';
  }
  function infoHtml() {
    return '<section class="panel rbio">' + head(infoName(), 0, null, S.page === 'artist' ? 'person' : 'rate_review') + '<div class="rtext">' +
      (S.text || tr('Empty')).split(/\n+/).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div></section>' +
      '<div class="rclose">' + pillHtml('data-rclose="1"', mi('close'), 'Close') + '</div>';
  }
  // The cover (or photo), the pills, the facts at one side; the lists at the other
  function viewHtml(cls, it, pills, facts, main) {
    return '<div class="rel' + cls + '"><div class="rside">' +
        '<div class="rcov">' + picHtml(it) + it.hires + '</div>' +
        '<div class="rbar">' + pills + infoBtn() + '</div>' +
        '<div class="rinfo">' + facts + '</div>' +
      '</div>' +
      '<div class="rmain"><div class="rlist' + (S.info && cls ? ' bio' : '') + '">' + main + '</div></div></div>';
  }
  function relHtml() { return viewHtml('', REL.it, playPills(REL.it.addr.mat), relFacts(S.facts), relMain()); }
  // An album's links, each a pill with its icon (cls: what a tap opens), off until its address is read
  function linkPill(cls, icon, name, on, attr) {
    return '<button class="rlink ' + cls + '" type="button"' + (on ? attr || '' : ' disabled') + '>' + mi(icon) + '<span>' + esc(name) + '</span></button>';
  }
  // (the line and both pills have their room from the start: nothing moves when the facts come)
  function relFacts(f) {
    var it = REL.it, n = REL.tracks.length, p = it.addr.mat.actions.more.params, format = p.hires ? 'Hi-Res Lossless' : p.lossless ? 'Lossless' : '';   // (Plugin.pm's markHiRes)
    return titleHtml(it) +
      '<div class="rsub">' + (f ? [f.year, n + ' ' + (n === 1 ? tr('track') : tr('tracks')), f.length, format].filter(Boolean).map(function (x) { return '<span class="rfact">' + esc(x) + '</span>'; }).join(' · ') : '&nbsp;') + '</div>' +
      '<div class="rlinks">' + linkPill('rwho', 'person', it.sub, f && f.artist, ' data-artist="' + esc(f && f.artist) + '"') + linkPill('rtidal', 'open_in_new', 'TIDAL', f && f.url) + '</div>';
  }
  // The tracks: Material's album rows (the number where the cover would be); an artist line on every track or none (none when
  // each is the album's artist). Search within: the tracks it matches.
  function relMain() {
    if (S.info) { return infoHtml(); }
    var showArt = REL.tracks.some(function (t) { return t.sub !== REL.it.sub; }), any = false;
    var html = REL.tracks.map(function (t, i) {
      if (!matches(t)) { return ''; }
      any = true;
      return '<div class="trk rtrk" data-r="' + (REG.push(t) - 1) + '"><span class="tnum">' + (i < 9 ? '0' : '') + (i + 1) + '</span><span class="tx"><span class="t">' + esc(t.title) + '</span>' +
        (showArt ? '<span class="s">' + esc(t.sub) + '</span>' : '') + '</span>' + rowBtns(t, view.useRecyclerForLists) + menuBtn(t) + '</div>';
    }).join('');
    return any ? '<section class="panel"><div class="tracks">' + html + '</div></section>' : none();
  }
  // The view fits the page's frame: wide, the cover, its pills and its facts down the side (at most 40% of the width), the
  // tracks scrolling in their own panel; upright, the cover centred (at most 360px, under half the frame), sized from the
  // frame at its tallest at this width (the keyboard, a phone's address bar only change the height: never shrink it, and a
  // first album opened while the keyboard closes grows to the frame once it has). The pills under the cover either way, as
  // Material's icon buttons where their words don't fit.
  var uprightAt = { w: 0, h: 0 };
  function sizeRel() {
    var rel = R && R.querySelector('.qmain .rel');
    if (!rel) { return; }
    // (rounded down: clientHeight can round up, and the page would get a scroll bar beside the list's)
    var side = rel.querySelector('.rside'), H = Math.floor(body().getBoundingClientRect().height), W = R.clientWidth, wide = R.classList.contains('wide');
    if (!wide) {
      if (uprightAt.w !== W || H > uprightAt.h) { uprightAt = { w: W, h: H }; }
      H = uprightAt.h;
    }
    R.style.setProperty('--rfh', (H - 16) + 'px');
    // Wide: the same cover for every album and artist at this size (not sized by what is on the page), in whole track rows,
    // three fewer than the frame holds over a fact block, less the gap above the pills (as upright), so they sit on a track
    // row; the gap under them is the gap above.
    var w = wide ? Math.max(4, Math.round(Math.min(W * 0.4, H - 16 - REL_FACTS) / ROW) - 3) * ROW - BAR_GAP : Math.min(360, Math.round(H * 0.45), side.clientWidth);
    var cover = function (n) { w = n; R.style.setProperty('--rcw', n + 'px'); };
    cover(w);
    var bar = side.querySelector('.rbar'), last = side.querySelector('.rinfo').lastElementChild, art = rel.classList.contains('art');
    // the width of a full row of pills (Play, Shuffle where Material's setting has it, Append, Next, the info button),
    // whichever of them this page has. how: '' with their words, ' tight' closer in, ' ic' as icons (page.css .rbar)
    var pillsWidth = function (how) {
      var all = document.createElement('div');
      all.className = 'rbar rfull' + how;
      all.innerHTML = playPills({ menu: [PLAY_ACTION, INSERT_ACTION, PLAY_SHUFFLE_ACTION] }) + infoBtn();
      side.appendChild(all);
      var n = all.offsetWidth;
      all.remove();
      return n;
    };
    // the height of what stands under an artist's pills: the latest release and its heading
    var artistFoot = function () {
      var f = document.createElement('div');
      f.className = 'rinfo rfull';
      f.innerHTML = '<div class="rlatest"><div class="rlab">A</div><div class="gi"></div></div>';
      side.appendChild(f);
      var n = f.offsetHeight + 8;   // (its margin, as page.css .rinfo)
      f.remove();
      return n;
    };
    // an artist's latest release: its tile (width, height), or its words beside its cover (page.css .lrow)
    var t = matTile(true), latest = function (row, width, height) {
      R.classList.toggle('lrow', row);
      R.style.setProperty('--lw', width + 'px');
      R.style.setProperty('--lh', height + 'px');
      R.style.setProperty('--lrl', height < 2 * ROW ? 1 : 2);   // the lines its title and artist may each take beside the cover
    };
    latest(false, t.w, t.h);
    if (wide) {
      // never narrower than its pills with their words, closer in if need be, while the frame still holds the cover over the
      // facts; nor than its pills as icons; in whole rows, as above
      var rows = function (n) { return Math.ceil((n + BAR_GAP) / ROW) * ROW - BAR_GAP; };
      var room = Math.floor((H - 16 - REL_FACTS) / ROW) * ROW - BAR_GAP, need = rows(pillsWidth(' ic'));
      var least = [rows(pillsWidth('')), rows(pillsWidth(' tight')), need].filter(function (n) { return n <= room; })[0] || need;
      if (w < least) { cover(least); }
      // never so big that an artist's latest release would run past the foot under it (album or artist, the same size); where
      // its tile leaves too little for the pills, a song row's height is kept for it
      var most = function () { return Math.floor((H - 8 - bar.offsetHeight - artistFoot()) / ROW) * ROW - BAR_GAP; };
      if (most() < least) { latest(true, t.w, ROW); }
      if (w > most()) { cover(Math.max(most(), need)); }
      // then it fills the height left: its tile, or its words beside its cover (120px for them) where the tile would be
      // smaller than a row's and that gives the bigger cover
      latest(true, t.w, ROW);
      var left = H - 16 - w - BAR_GAP - bar.offsetHeight - artistFoot() + ROW, words = t.h - t.w;
      var under = Math.min(left - words, w), beside = Math.min(left, w - 163);
      if (under >= t.w || under >= beside) { latest(false, under, under + words); } else { latest(true, t.w, Math.max(ROW, beside)); }
    } else {
      // upright too: the cover as wide as its pills WITH their words (desktop's look) where the side holds them; else icons
      var wd = pillsWidth('');
      if (w < wd && wd <= side.clientWidth) { cover(wd); }
    }
    bar.classList.remove('tight', 'ic');
    ['tight', 'ic'].forEach(function (c) { if (bar.scrollWidth > bar.clientWidth + 1) { bar.classList.remove('tight'); bar.classList.add(c); } });
    // Wide, the side taller than the window: the whole page scrolls as one (page.css .short), one scroll bar
    R.classList.toggle('short', wide && !!last && last.getBoundingClientRect().bottom - rel.getBoundingClientRect().top > H - 8);
    R.classList.toggle('low', H < 324 + t.h);   // too low for the biography's own box over Close and Similar Artists, a row of tiles (page.css .low)
    // Wide: the list ends on the track row level with the foot of the facts (an artist's lists: at the page's foot).
    var list = rel.querySelector('.rlist');
    if (art) { R.style.setProperty('--rlh', 'none'); return; }
    if (!wide || !last) { return; }
    var lr = last.getBoundingClientRect();
    R.style.setProperty('--rlh', (Math.floor((lr.bottom - 12 - list.getBoundingClientRect().top) / ROW) + 1) * ROW + 'px');
  }
  var ROW = 47, REL_FACTS = 218, BAR_GAP = 8;   // BAR_GAP: page.css .rside > .rbar margin-top
  // ⓘ: the review (an artist's biography) in the lists' place, brought into view; Close puts the page back where it was.
  var infoAt = null;
  function toggleInfo() {
    S.info = !S.info;
    var on = S.info, b = R.querySelector('.rinfo-btn'), m = R.querySelector('.qmain .rlist'), art = S.page === 'artist';
    b.setAttribute('aria-pressed', String(on));
    if (on) { infoAt = { page: body().scrollTop, list: m.scrollTop }; }
    fill(m, art ? artMain() : relMain());
    m.scrollTop = 0;
    m.classList.toggle('bio', art && on);
    if (on) {
      // its head at the top of the page's frame; wide, where it is already, nothing moves
      body().scrollTop += m.getBoundingClientRect().top - body().getBoundingClientRect().top - 8;
    } else {
      var was = infoAt || { page: 0, list: 0 };
      infoAt = null;
      m.scrollTop = was.list;
      body().scrollTop = was.page;
      if (art && S.q) { artFilter(); }
    }
  }

  // ---- An artist: the plugin's artist menu, each of its lists a row (as Home's), in its order: Top Tracks (the pills play
  // it), Albums (TIDAL lists the newest first: the latest release), Singles & EPs, Compilations, the mix, Similar Artists.
  var ART = null;   // the rows of the artist on view
  function openArtist(it, ev) { tap(it.addr, { page: 'artist', art: { it: it } }, ev); }
  function artistPage() {
    var my = S, it = S.art.it, id = tidalId(it);
    return items('tidalbrowser', ['artist:' + id], '0').then(function (r) {
      var rows = r.rows.filter(at);
      return readList(at(rows[1]), rowMax() + 1).then(function (d) {
        if (my !== S) { return; }   // (another step is on view: dropped, as Material drops a late read)
        var latest = d.items[0];
        ART = rows;
        return viewHtml(' art', it, playPills(at(rows[0]).mat),
          (latest ? '<div class="rlatest"><div class="rlab">' + esc(tr('Latest release')) + '</div>' + tileHtml(latest) + '</div>' : ''), artMain());
      });
    });
  }
  // its lists; the biography in their place, over Similar Artists
  function artMain() { return S.info ? infoHtml() + rowsHtml(ART.slice(-1)) : rowsHtml(ART); }
  // Search within an artist: each of its lists read whole on the first word typed (once), its matches in its row; a row with
  // none goes. scrollTo: where Back left it, set once the rows are in.
  var artSeq = 0;
  function artFilter(scrollTo) {
    var my = ++artSeq, list = R.querySelector('.qmain .rlist');
    if (!list) { return; }
    if (!S.q) { fill(list, artMain()); return; }
    Promise.all(ART.map(function (x) { return readList(at(x), LMS_BATCH_SIZE); })).then(function (all) {
      if (my !== artSeq || !list.isConnected || S.info) { return; }   // (S.info: the biography is on view)
      fill(list, all.map(function (d, i) {
        var hit = d.items.filter(matches);
        return shelfHtml(String(ART[i].text), at(ART[i]), { count: hit.length, items: hit });
      }).join('') || none());
      if (scrollTo) { scroller().scrollTop = scrollTo; }
    }).catch(function (e) { if (my === artSeq && list.isConnected && !S.info) { fill(list, failHtml(e)); } });
  }
  // An album's artist, by its id: our own menu's one row for it, tapped once read
  function openArtistId(id, ev) {
    reading({ id: view.current.id }, items('tidalbrowser', ['artist:' + id], '', 1), function (r) { openArtist(tile(r.rows[0]), ev); });
  }

  function stepName(s) { return s.page === 'search' ? s.search : s.page === 'list' || s.page === 'menu' ? s.list.title : s.page === 'release' ? s.rel.from : s.page === 'artist' ? s.art.it.title : TITLE; }

  // ------------------------------------------------------------------ the page's choosers
  // The choosers: a button showing what is chosen; it opens a list of every choice, the current one ticked
  // (which there are: showChooser).
  function menuEl() { return R.querySelector('.qmenu'); }
  function placeList(btn, right) {
    var m = menuEl(), r = btn.getBoundingClientRect(), w = m.offsetWidth;
    m.style.top = Math.round(r.bottom + 4) + 'px';
    m.style.left = Math.round(Math.max(8, Math.min(right ? r.right - w : r.left, rightEdge() - w - 8))) + 'px';
    m.style.maxHeight = Math.max(160, Math.min(440, innerHeight - r.bottom - 16)) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    var on = m.querySelector('[aria-selected="true"]');
    m.scrollTop = on ? on.offsetTop - m.clientHeight / 2 + on.offsetHeight / 2 : 0;
  }
  function optHtml(i, name, on) {
    return '<div class="mitem" role="option" tabindex="-1" data-i="' + i + '" aria-selected="' + on + '"><span class="mi chk">check</span><span class="mt2">' + esc(name) + '</span></div>';
  }
  // A step's tools in Material's ⋮: search within; a list's sort and view; last, an album's or an artist's TIDAL favourites
  // (STEPFAV: its row, read before the menu opens).
  var STEPFAV = null;
  function moreHtml() {
    var it = function (i, icon, name, sub) {
      return '<div class="mitem xitem" role="menuitem" tabindex="-1" data-i="' + i + '">' + icon + '<span class="mt2">' + esc(name) + '</span>' + (sub ? '<span class="xsub">' + esc(sub) + '</span>' : '') + '</div>';
    };
    return it(0, svgi('text-search'), tr('Search within'), S.q) +
      (CUR ? it(1, mi('sort'), tr('Sort'), tr(SORTN[S.sort])) : '') +
      (CUR && !CUR.songs ? it(2, svgi(gridOn() ? 'list' : 'grid'), tr('Toggle view')) : '') +
      (STEPFAV ? it(3, mi(STEPFAV.icon), STEPFAV.title) : '');
  }
  function pickMore(i, at) {
    closeChooser();
    if (i === 0) { openWithin(); }
    if (i === 1) { showChooser('s', CUR.sorts.map(function (k, n) { return optHtml(n, tr(SORTN[k]), k === S.sort); }).join(''), at, true); }
    if (i === 2) { setGrid(!gridOn()); }
    if (i === 3) { view.doTextClick(STEPFAV.row); }
  }
  function openMenu(btn) {
    if (btn.classList.contains('xmore')) {
      var of = S.page === 'artist' ? S.art.it : S.page === 'release' ? S.rel.it : null;
      var open = function (row) { STEPFAV = row && favAct(row); showChooser('x', moreHtml(), R.querySelector('.xmore'), true); };
      if (of && canFav(of.addr.mat)) { reading({ id: view.current.id }, favRow(of.addr.mat), open); } else { open(null); }
      return;
    }
    showChooser('p', PARTS.map(function (x, i) { return optHtml(i, tr(x[1]), x[0] === S.part); }).join(''), btn, false);
  }
  // A chooser shown (mode: p Home's part, x the ⋮, s sort), one of Material's menus while it shows (menuShown).
  function showChooser(mode, html, btn, right) {
    var m = menuEl();
    m.setAttribute('data-mode', mode);
    m.innerHTML = html;
    paintSvgs(m);
    m.hidden = false;
    menuShown(mode, true);
    placeList(btn, right);
  }
  function closeChooser() {
    var m = menuEl();
    if (!m.hidden) { m.hidden = true; menuShown(m.getAttribute('data-mode'), false); }
    R.querySelectorAll('.pick[aria-expanded="true"]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
  }
  // The page's menus are Material's menus while they show (store.js menuVisible, as each of Material's own menus tells it,
  // under a name of its own): in its visibleMenus, so Material's own taps, Back and Home leave the step be while one shows
  // (browseClick, backBtnPressed, homeBtnPressed), as do the page's bar's (browseHeaderAction's: menuOpen); Esc and a
  // phone's back close it (main.js handleEsc: closeMenu); a tap outside closes it (outside).
  function menuShown(name, on) { store.commit('menuVisible', { name: 'tidalbrowser-' + name, shown: on }); }
  function menuOpen() { return store.state.visibleMenus.size > 0; }
  // Vuetify 1.5's v-menu (its click-outside, on Material's app element as the click starts): a click outside a menu
  // shown closes it once the click is done, so the click meets the menu still open; a click made by a script, or one with
  // no pointer, is left alone (Vuetify's own rule).
  function outside(e) {
    if (!R || ('isTrusted' in e && !e.isTrusted) || ('pointerType' in e && !e.pointerType)) { return; }
    var path = e.composedPath(), m = menuEl(), mode = !m.hidden && path.indexOf(m) < 0 ? m.getAttribute('data-mode') : null;
    if (mode) { setTimeout(function () { if (R && !menuEl().hidden && menuEl().getAttribute('data-mode') === mode) { closeChooser(); } }, 0); }
  }
  // The step on view changed (a tab, a part) by Material's refreshList(false): no Back is
  // added. The step and its command change with the answer (changed), as Material's do (browseHandleListResponse).
  function change(next) {
    if (view.fetchingItem !== undefined) { return; }
    var was = view.command;
    S.next = next;
    S.nextCmd = view.command = tabCmd(Object.assign({}, S, next));
    view.refreshList(false);
    view.command = was;
  }
  // Material's read of a changed step is back: the step's record takes the change, and it is drawn from the top.
  function changed(rec) {
    view.command = rec.nextCmd;
    Object.assign(rec, rec.next, { next: null, reads: null, secs: null });
    DRAWN = null;
    view.$nextTick(function () { render(0); });
  }
  // A sort picked: kept for the section (Material's setAlbumSort), then the list drawn in it.
  function pickSort(i) {
    S.sort = CUR.sorts[i];
    if (S.list.of) { setLocalStorageVal(sortKey(S.list), S.sort); }
    closeChooser();
    redrawX();
    body().scrollTop = 0;
  }
  // Search within's field closed (the ⋮ in the active colour while it holds words).
  function closeWithin(force) {
    var w = R.querySelector('.within.open');
    if (!w || (!force && R.getRootNode().activeElement === w.querySelector('input'))) { return; }
    w.classList.remove('open');
    markMore();
    markClear();
  }
  // Back with one of the page's fields open (as Material's Back with its search within open: browseGoBack): the field
  // closes, and that is all.
  function closeField() {
    var w = R.querySelector('.within.open'), qs = R.querySelector('.qsearch.open');
    if (w) { w.querySelector('input').blur(); closeWithin(true); return true; }
    if (qs) { qs.querySelector('input').blur(); openSearch(false); return true; }
    return false;
  }
  // The ⋮'s Search within, and Material's search-within key: the page's search within where the step has one, else TIDAL's
  // search; with TIDAL's search open, that search (Material's: a search open is the one its key goes to)
  function openWithin() {
    var w = R.querySelector('.within');
    if (w && !R.querySelector('.qsearch.open')) { w.classList.add('open'); w.querySelector('.wclr').hidden = false; w.querySelector('input').focus(); } else { openSearch(true); }
  }
  // TIDAL's search field opened (on) or closed.
  function openSearch(on) {
    R.querySelector('.qsearch').classList.toggle('open', on);
    if (on) { R.querySelector('.qsearch input').focus(); }
  }
  // A typed search: Material's entry on the plugin's Search row (read from its top menu).
  function search(term) {
    term = term.trim();
    if (!term) { return; }
    R.querySelector('.qsearch input').blur();
    reading(view.current, items('tidal', []), function (r) {
      var row = r.rows.filter(function (x) { return x.type === 'search'; })[0];
      if (!row) { bus.$emit('showError', undefined, r.window.textarea); return; }   // TIDAL's own word for it (not signed in)
      var item = Object.assign({}, row._mat);
      REC.set(item, stepRec({ page: 'search', search: term }));
      view.entry(item, term);
    });
  }
  // The ⋮ in the active colour while a search within is on.
  function markMore() {
    var xm = R.querySelector('.qxt .xmore');
    if (xm) { xm.classList.toggle('on', !!S.q); }
  }

  // Material's svg icons in the text colour (a mask over currentColor, so every theme).
  function paintSvgs(root) {
    root.querySelectorAll('.svgi[data-svg]').forEach(function (e) {
      var u = 'url(/material/svg/' + e.getAttribute('data-svg') + '?c=000)';
      e.style.webkitMaskImage = u;
      e.style.maskImage = u;
    });
  }

  // ------------------------------------------------------------------ the page's events (all on its root)
  function itemAt(el) { var r = el && REG[Number(el.getAttribute('data-r'))]; return r ? r.addr : null; }
  function bind() {
    R.addEventListener('click', click);
    // Material's item menu on a right click (its contextMenu: off a mobile only), as on its own rows; else its ⋮
    R.addEventListener('contextmenu', function (e) {
      var t = e.target.closest('.gi[data-r], .trk[data-r]');
      if (!t) { return; }
      e.preventDefault();
      if (!IS_MOBILE) { itemMenu(itemAt(t), e); }
    });
    R.addEventListener('input', function (e) {
      if (e.target.closest('.within')) { S.q = e.target.value; qChanged(); }
    });
    // Enter in a field acts as it is let go (Material's fields: keyup.enter), if it was pressed there too: a button's Enter that
    // opens a field is let go in it. Keys typed in a field stay in it: Material's jump to a letter (browseHandleKey) skips its
    // own fields but can't see into the page. Esc goes on to Material.
    var pressed = null;   // where Enter was pressed
    R.addEventListener('keydown', function (e) { if (e.key === 'Enter') { pressed = e.target; } });
    R.addEventListener('keyup', function (e) {
      if (!e.target.matches('input') || e.key === 'Escape') { return; }
      e.stopPropagation();
      if (e.key !== 'Enter' || pressed !== e.target) { return; }
      if (e.target.matches('.qsearch input')) { search(e.target.value); } else { e.target.blur(); closeWithin(true); }
    });
    R.querySelector('.qb').addEventListener('scroll', closeChooser, { passive: true });
    // Material's scroll bar on a phone or a tablet: shown while the list is touched or scrolls (its mobile-scroll.js)
    msRegister(view, R.querySelector('.qb'));
    R.querySelector('.qb').addEventListener('scroll', function (e) { if (!e.target.matches('.scroller')) { msHandleScrollEvent(view); } }, { passive: true, capture: true });
    // A swipe on an image row, or on any tile on a phone, changes no page and opens no queue (Material's touchStart and swipe, which can't see into the page)
    R.addEventListener('touchend', function (e) { if (e.target.closest(store.state.desktopLayout ? '.scroller' : '.gi, .scroller')) { view.$root.touch = undefined; } });
  }
  // Each tap is Material's own (its click, itemAction or itemMenu, with their checks); the page's own choosers and fields act
  // at once. The bar's buttons, as Material's toolbar actions (browseHeaderAction), leave the step be while a menu is open
  // (menuOpen; the tap closes the menu: outside).
  function click(e) {
    var t = e.target;
    if (t.closest('.qback')) { return; }   // Material's own back button (build)
    if (t.closest('.qhome')) { view.homeBtnPressed(); return; }
    if (t.closest('.qtt')) { if (!menuOpen()) { closeField(); view.showHistory(e); } return; }   // Material's title: its list of steps
    if (t.closest('.qsopen')) { if (!menuOpen()) { openSearch(true); } return; }
    if (!t.closest('.within')) { closeWithin(); }
    var inp = R.querySelector('.qsearch input');
    if (!t.closest('.qsearch') && !inp.value) { openSearch(false); }
    // TIDAL's search's ✕: clears it and keeps the cursor in it (Material's clearable field); empty: closes it
    if (t.closest('.qsearch .clr')) { e.preventDefault(); if (inp.value) { inp.value = ''; inp.focus(); } else { openSearch(false); } return; }
    var tab = t.closest('.qtab');
    if (tab) {
      var to = tab.getAttribute('data-tab');
      if (!menuOpen() && to !== S.tab) { change({ tab: to, page: to }); }
      return;
    }
    var more = t.closest('.more[data-more]');
    if (more) { openList(MORE[Number(more.getAttribute('data-more'))], e); return; }
    if (t.closest('.wclr') && !S.q) { e.preventDefault(); closeWithin(true); return; }
    if (t.closest('.wclr')) { e.preventDefault(); S.q = ''; R.querySelector('.within input').value = ''; qChanged(); R.querySelector('.within input').focus(); return; }
    var tm = t.closest('.tmenu');
    if (tm) { e.stopPropagation(); itemMenu(itemAt(tm.closest('[data-r]')), e); return; }
    var ha = t.closest('[data-act]');
    if (ha) { act(itemAt(ha.closest('[data-r]')), ha.getAttribute('data-act'), e); return; }
    // An album's or an artist's pills, its ⓘ, its links (TIDAL's page, the artist)
    var pl = t.closest('[data-pl]');
    if (pl) { if (!menuOpen()) { act(S.page === 'artist' ? at(ART[0]) : REL.it.addr, pl.getAttribute('data-pl'), e); } return; }
    if (t.closest('.rinfo-btn, [data-rclose]')) { if (!menuOpen()) { openInfo(); } return; }
    if (t.closest('.rtidal')) { if (!tapWaits()) { openWebLink({ weblink: S.facts.url, title: REL.it.title }); } return; }
    var rl = t.closest('.rlink[data-artist]');
    if (rl) { if (!tapWaits()) { openArtistId(rl.getAttribute('data-artist'), e); } return; }
    // A tile or a list row: an album opens the release view, an artist the artist view; a genre its menu, a mood its list; a
    // playlist or a mix Material's own page; a track Material's menu, a second tap its play.
    var el = t.closest('.qmain .gi[data-r], .qmain .trk[data-r]');
    if (el) {
      var it = REG[Number(el.getAttribute('data-r'))];
      if (!it) { return; }
      // Material's grid tile (browse-page.js): a tap on its title under a picture opens its item menu; on its subtitle, its
      // clickSubtitle: on a touch screen without its "touch links" setting, the item menu; else the tile's own tap
      if (el.classList.contains('gi') && ((t.closest('.git') && it.image) || (t.closest('.gis') && IS_MOBILE && !lmsOptions.touchLinks))) { itemMenu(it.addr, e); return; }
      if (it.kind === 'album') { openRelease(it, sectionOf(el), e); } else if (it.kind === 'round') { openArtist(it, e); } else if (it.kind === 'genre' || it.kind === 'mood') { openExplore(it, e); } else { tap(it.addr, null, e); }
      return;
    }
    var pk = t.closest('.pick');
    if (pk) { if (!menuOpen()) { openMenu(pk); } return; }
    var opt = t.closest('.mitem');
    if (opt) {
      var mode = menuEl().getAttribute('data-mode'), i = Number(opt.getAttribute('data-i'));
      if (mode === 'x') { pickMore(i, R.querySelector('.xmore')); } else if (mode === 's') { pickSort(i); } else { closeChooser(); if (PARTS[i][0] !== S.part) { change({ part: PARTS[i][0] }); } }
    }
  }

  // ------------------------------------------------------------------ drawing a step
  var seq = 0;   // a redraw of the step on view (a tab, a part, a resize): the latest one draws (as Material's nextReqId)
  // A step drawn as Material moves between its pages: what is on view stays (the item tapped on Material's grey card) while
  // Material reads the next step; then the step is shown at once, the page's own reads for it under its loading line.
  function render(scrollTo) {
    if (!R) { return; }
    var my = ++seq, page = S.page, main = R.querySelector('.qmain');
    layout(true);
    R.removeAttribute('data-ready');
    closeChooser();
    if (page !== 'list') { CUR = null; }
    infoAt = null;
    // a step Material has just shown: shown at once, its rows as they come in (the step before is gone, as Material's list);
    // the step on view drawn again (its width changed): what is on view stays, and works, until its rows are in
    if (DRAWN !== S || !main.firstChild || main.querySelector(':scope > .loading')) {
      REG = [];
      MORE = [];
      LAZY = [];
      if (seen) { seen.disconnect(); }
      frame(page);
      main.innerHTML = loading();
    }
    // TIDAL's search closed, with a search's own words in it: once a step, so words typed while its rows come in stay
    if (DRAWN !== S) { R.querySelector('.qsearch input').value = page === 'search' ? S.search : ''; openSearch(false); }
    DRAWN = S;
    var draw = { home: home, explore: explore, coll: collection, menu: menuPage, list: listPage, search: searchPage, release: release, artist: artistPage }[page];
    (S.own && !S.raw ? Promise.reject(new Error(tr('Empty'))) : draw()).then(function (html) {
      if (my !== seq || !R) { return; }
      frame(page);
      main.innerHTML = html;
      paintSvgs(main);
      sizeRel();
      if (document.fonts) { document.fonts.ready.then(function () { if (my === seq) { sizeRel(); } }); }
      body().scrollTop = 0;   // (a wide album's or artist's own list scrolls: the page behind it from its top)
      scroller().scrollTop = scrollTo || 0;
      settle();
      if (page === 'artist' && S.q) { artFilter(scrollTo); }
      R.setAttribute('data-ready', '1');
    }).catch(function (e) {
      if (my !== seq || !R) { return; }
      frame(page);
      main.innerHTML = failHtml(e);
      R.setAttribute('data-ready', '1');
    });
  }
  // The page's bar for a step: its tab on, Home's part in its chooser (on Home alone), its title; a list, a search,
  // an album, an artist: no logo or bar, its tools in the top row's ⋮.
  function frame(page) {
    homeBtn();
    var sub = page !== S.tab, xt = R.querySelector('.qxt');
    R.classList.toggle('sub', sub);
    R.classList.toggle('relview', page === 'release' || page === 'artist');
    xt.innerHTML = sub ? toolsHtml() : '';
    paintSvgs(xt);
    markMore();
    R.querySelectorAll('.qtab').forEach(function (b) {
      var on = b.getAttribute('data-tab') === S.tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    R.querySelector('.qfilter').hidden = page !== 'home';
    R.querySelector('.gpick .pt').textContent = tr(PARTS.filter(function (x) { return x[0] === S.part; })[0][1]);
    R.querySelector('.qtt').innerHTML = '<span class="cur">' + esc(stepName(S)) + '</span>' + (sub && CUR ? '<span class="n">' + CUR.d.count + '</span>' : '');
  }
  // New content put in a part of the page, its rows watched (settle).
  function fill(el, html) {
    el.innerHTML = html;
    settle();
  }
  function settle() {
    R.querySelectorAll('.qmain .panel.lazy:not([data-w])').forEach(function (p) {
      seen = seen || new IntersectionObserver(lazyIn);
      p.setAttribute('data-w', '1');
      seen.observe(p);
    });
  }

  // Material's browse view is mounted before this file runs (it loads after main.js); a phone's may come a moment later.
  var tries = 0;
  (function start() {
    try { if (hook()) { return; } } catch (e) { return; }
    if (++tries < 50) { setTimeout(start, 200); }
  })();
})();
