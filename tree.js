/* Family tree explorer for tree.html. Plain JavaScript, no libraries.
   Reads window.FAMILY_TREE (assets/tree-data.js; the shape is in tree-data-contract.md).

   Part 1 turns the data into a tree it can trust: couples entered twice become one, a person
   can't be their own parent, and nothing walks the tree without remembering where it has been.
   It needs no page, so tests load it in node.
   Part 2 draws the page: one person at the centre, parents above, partner beside, children below. */
(function (global) {
  'use strict';

  /* ---------- Part 1: the tree as data ---------- */

  function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }

  function norm(text) {
    var s = String(text == null ? '' : text).toLowerCase();
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s.replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, '');
  }

  var ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
  function nth(n) {
    var t = n % 100, u = n % 10;
    return n + (t > 10 && t < 14 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th');
  }
  function greats(n) { return n <= 0 ? '' : n === 1 ? 'great-' : n === 2 ? 'great-great-' : nth(n) + ' great-'; }

  /* What A is to B, when A is `da` generations below the ancestor they share and B is `db` below.
     The data doesn't say who is a man or a woman, so the words don't either. */
  function kinName(da, db) {
    if (da === 0 && db === 0) return 'the same person';
    if (da === 0) return db === 1 ? 'parent' : greats(db - 2) + 'grandparent';
    if (db === 0) return da === 1 ? 'child' : greats(da - 2) + 'grandchild';
    if (da === 1 && db === 1) return 'brother or sister';
    if (da === 1) return greats(db - 2) + 'aunt or ' + greats(db - 2) + 'uncle';
    if (db === 1) return greats(da - 2) + 'niece or ' + greats(da - 2) + 'nephew';
    var degree = Math.min(da, db) - 1, removed = Math.abs(da - db);
    return (ORDINALS[degree] || nth(degree)) + ' cousin' +
      (removed === 0 ? '' : removed === 1 ? ' once removed' : removed === 2 ? ' twice removed' : ' ' + removed + ' times removed');
  }
  function article(words) { return /^([aeio]|8|11\D|18\D)/.test(words) ? 'an ' : 'a '; }

  /* The year of a marriage. build-site passes the source's own words ("on 29 Nov 1773 in St Mary's
     Parish Church, Kenninghall", "(1894-1971) on the 23rd April 1939", now and then words that are
     no date at all). The tree shows the year alone, and only when the words hold exactly one outside
     brackets; the person's page has the rest. */
  function wedYear(text) {
    if (text == null || text === '') return '';
    var s = String(text).replace(/\([^()]*\)/g, ' ');
    if (/[()]/.test(s)) return '';
    var found = [], re = /(^|\D)(1[5-9]\d\d|20\d\d)(?=\D|$)/g, m;
    while ((m = re.exec(s))) if (found.indexOf(m[2]) < 0) found.push(m[2]);
    if (found.length !== 1) return '';
    return (/^\s*(about|abt\.?|circa|c\.)\s*\d{4}\s*$/i.test(s) ? 'about ' : '') + found[0];
  }

  function buildModel(data) {
    data = data || {};
    var source = data.people || {}, people = {}, ids = [];
    Object.keys(source).forEach(function (id) {
      var p = source[id] || {};
      people[id] = {
        id: id, n: String(p.n || id), b: p.b ? String(p.b) : '', d: p.d ? String(p.d) : '',
        f: Array.isArray(p.f) ? p.f.map(String) : [], u: p.u ? String(p.u) : '', p: p.p ? String(p.p) : ''
      };
      ids.push(id);
    });

    /* Couples. A partner or child the data doesn't hold is a person who isn't shown. */
    var unions = [], byKey = {};
    (Array.isArray(data.couples) ? data.couples : []).forEach(function (c, i) {
      if (!c) return;
      var partners = [], ghosts = 0, kids = [], hidden = Math.max(0, parseInt(c.h, 10) || 0);
      (Array.isArray(c.a) ? c.a : []).forEach(function (a) {
        if (a == null || !has(people, a)) ghosts++;
        else if (partners.indexOf(a) < 0) partners.push(a);
      });
      (Array.isArray(c.c) ? c.c : []).forEach(function (k) {
        if (k == null || !has(people, k)) hidden++;
        else if (kids.indexOf(k) < 0 && partners.indexOf(k) < 0) kids.push(k);   // nobody is their own child
      });
      if (!partners.length && !(ghosts && kids.length)) return;
      var u = { id: String(c.id || 'couple' + i), partners: partners, ghosts: ghosts, kids: kids, h: hidden,
                hUnsure: false, m: wedYear(c.m) ? [wedYear(c.m)] : [] };
      var key = partners.slice().sort().join('|') + '#' + ghosts;
      var same = null;
      (byKey[key] || []).forEach(function (t) {
        /* The same two people entered twice are one couple. With a partner who isn't shown we
           can't see that it is the same partner, unless both records name the same child. */
        if (same) return;
        if (!ghosts || t.kids.some(function (k) { return kids.indexOf(k) >= 0; })) same = t;
      });
      if (same) {
        kids.forEach(function (k) { if (same.kids.indexOf(k) < 0) same.kids.push(k); });
        u.m.forEach(function (m) { if (same.m.indexOf(m) < 0) same.m.push(m); });
        if (u.h && same.h) same.hUnsure = true;
        same.h = Math.max(same.h, u.h);
        return;
      }
      (byKey[key] = byKey[key] || []).push(u);
      unions.push(u);
    });

    var asPartner = {}, asChild = {};
    function add(map, id, u) { (map[id] = map[id] || []).push(u); }
    unions.forEach(function (u) {
      u.partners.forEach(function (p) { add(asPartner, p, u); });
      u.kids.forEach(function (k) { add(asChild, k, u); });
    });

    /* A person's parents: one group for each couple that records them as a child. A record that
       only repeats part of a fuller one (the father alone, beside father and mother) is dropped. */
    var parentCache = {};
    function parentGroups(id) {
      if (parentCache[id]) return parentCache[id];
      var groups = [], seen = {};
      (asChild[id] || []).forEach(function (u) {
        var key = u.partners.slice().sort().join('|') + '#' + u.ghosts;
        if (seen[key]) return;
        seen[key] = true;
        groups.push({ union: u, parents: u.partners.slice(), ghosts: u.ghosts });
      });
      groups = groups.filter(function (g) {
        if (g.ghosts) return true;
        return !groups.some(function (o) {
          return o !== g && o.parents.length > g.parents.length &&
            g.parents.every(function (p) { return o.parents.indexOf(p) >= 0; });
        });
      });
      return (parentCache[id] = groups);
    }

    /* A person's own families: one for each couple they are in. A child recorded under two of
       them (with the partner, and again with no partner named) is shown once, in the fuller one. */
    var familyCache = {};
    function familiesOf(id) {
      if (familyCache[id]) return familyCache[id];
      var mine = asPartner[id] || [], claimed = {}, kidsOf = {};
      mine.map(function (u, i) { return { u: u, i: i }; })
        .sort(function (x, y) {
          return (y.u.partners.length + y.u.ghosts) - (x.u.partners.length + x.u.ghosts) || x.i - y.i;
        })
        .forEach(function (x) {
          kidsOf[x.u.id] = x.u.kids.filter(function (k) {
            if (claimed[k]) return false;
            claimed[k] = true;
            return true;
          });
        });
      var out = [], ghostOnly = 0;
      mine.forEach(function (u) {
        var fam = { union: u, partners: u.partners.filter(function (p) { return p !== id; }), ghosts: u.ghosts,
                    kids: kidsOf[u.id], h: u.h, hUnsure: u.hUnsure, m: u.m };
        if (fam.partners.length || fam.kids.length || fam.h) out.push(fam);
        else if (fam.ghosts) ghostOnly++;          // a partner who isn't shown, and nothing else: only counted
      });
      out.ghostOnly = ghostOnly;
      /* The family with a partner to show leads: it is the one drawn beside the person. */
      var lead = -1;
      out.forEach(function (fam, i) { if (lead < 0 && (fam.partners.length || fam.ghosts)) lead = i; });
      if (lead > 0) out.unshift(out.splice(lead, 1)[0]);
      return (familyCache[id] = out);
    }
    function kidCount(id) {
      return familiesOf(id).reduce(function (n, fam) { return n + fam.kids.length; }, 0);
    }
    function partnersOf(id) {
      var out = [];
      (asPartner[id] || []).forEach(function (u) {
        u.partners.forEach(function (p) { if (p !== id && out.indexOf(p) < 0) out.push(p); });
      });
      return out;
    }
    function unionOf(a, b) {
      var found = null;
      (asPartner[a] || []).forEach(function (u) { if (!found && u.partners.indexOf(b) >= 0) found = u; });
      return found;
    }

    function life(id) {
      var p = people[id];
      if (!p) return '';
      return p.b && p.d ? p.b + '\u2013' + p.d : p.b ? 'born ' + p.b : p.d ? 'died ' + p.d : '';
    }

    /* Everyone above a person, with how many generations up and the child we came by.
       Breadth first with a record of who has been seen, so a loop in the data stops there. */
    var ancestorCache = {};
    function ancestors(id) {
      if (ancestorCache[id]) return ancestorCache[id];
      var seen = {}, queue = [id], at = 0;
      seen[id] = { d: 0, prev: null };
      while (at < queue.length) {
        var x = queue[at++];
        (asChild[x] || []).forEach(function (u) {
          u.partners.forEach(function (p) {
            if (!has(seen, p)) { seen[p] = { d: seen[x].d + 1, prev: x }; queue.push(p); }
          });
        });
      }
      return (ancestorCache[id] = seen);
    }
    function lineDown(map, from) {          // from an ancestor down to the person the map belongs to
      var line = [], x = from, guard = 0;
      while (x != null && guard++ < 10000) { line.push(x); x = map[x].prev; }
      return line;
    }

    /* The nearest ancestor two people share, and the line from it down to each. */
    function blood(a, b) {
      var A = ancestors(a), B = ancestors(b), best = null;
      Object.keys(A).sort().forEach(function (c) {
        if (!has(B, c)) return;
        var da = A[c].d, db = B[c].d, sum = da + db;
        if (!best || sum < best.sum || (sum === best.sum && Math.max(da, db) < Math.max(best.da, best.db))) {
          best = { sum: sum, da: da, db: db, top: c };
        }
      });
      if (!best) return null;
      var legA = lineDown(A, best.top), legB = lineDown(B, best.top), apex = [best.top];
      if (best.da > 0 && best.db > 0) {
        /* The other parent joins the top only when both lines come down from that same couple. */
        (asPartner[best.top] || []).forEach(function (u) {
          if (u.kids.indexOf(legA[1]) < 0 || u.kids.indexOf(legB[1]) < 0) return;
          u.partners.forEach(function (p) { if (apex.indexOf(p) < 0) apex.push(p); });
        });
      }
      return { da: best.da, db: best.db, apex: apex, legA: legA, legB: legB };
    }

    /* How two people are related, as far as the tree can show it and no further:
       partners; related by birth; or one step of marriage at either end of a link by birth. */
    function relate(a, b) {
      var out = { kind: 'none', a: a, b: b, partners: null, blood: null, marriage: null };
      if (!has(people, a) || !has(people, b)) return out;
      if (a === b) { out.kind = 'same'; return out; }
      out.partners = unionOf(a, b);
      out.blood = blood(a, b);
      if (!out.partners && !out.blood) {
        var best = null;
        [a].concat(partnersOf(a)).forEach(function (x) {
          [b].concat(partnersOf(b)).forEach(function (y) {
            if (x === a && y === b) return;
            var hops = (x !== a ? 1 : 0) + (y !== b ? 1 : 0);
            var link = x === y ? { da: 0, db: 0, apex: [x], legA: [x], legB: [x] } : blood(x, y);
            if (!link) return;
            var cost = link.da + link.db + hops;
            if (!best || cost < best.cost || (cost === best.cost && hops < best.hops)) {
              best = { cost: cost, hops: hops, x: x, y: y, blood: link };
            }
          });
        });
        if (best) out.marriage = best;
      }
      out.kind = out.partners ? 'partners' : out.blood ? 'blood' : out.marriage ? 'marriage' : 'none';
      return out;
    }

    function nameOf(id) { return people[id] ? people[id].n : ''; }
    function namesOf(list) {
      var names = list.map(nameOf);
      return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
    }
    function wedSentence(a, b) {
      var u = unionOf(a, b), when = u && u.m.length ? u.m.join(' or ') : '';
      if (!when) return nameOf(a) + ' and ' + nameOf(b) + ' are partners in the tree.';
      return nameOf(a) + ' and ' + nameOf(b) + ' married' + (/^\d/.test(when) ? ' in ' : ' ') + when + '.';
    }
    function bloodSentences(a, b, link) {
      var kin = kinName(link.da, link.db);
      var out = [nameOf(a) + ' is ' + article(kin) + kin + ' of ' + nameOf(b) + '.'];
      if (link.da > 0 && link.db > 0) {
        out.push((link.da === 1 && link.db === 1 ? 'Both are children of ' : 'Both descend from ') + namesOf(link.apex) + '.');
      }
      return out;
    }
    /* The relationship in sentences, each one a single fact from the tree. */
    function describe(rel) {
      if (rel.kind === 'same') return ['That is the same person.'];
      if (rel.kind === 'none') {
        /* Only birth, and one marriage at either end, were looked for: say so, and claim no more. */
        return ['The tree shows no link by birth between ' + nameOf(rel.a) + ' and ' + nameOf(rel.b) +
                ', or through a marriage of either of them.',
                'There may be a longer link through other people\u2019s marriages, or through people who may be living, who are left out of this tree.'];
      }
      var out = [];
      if (rel.partners) out.push(wedSentence(rel.a, rel.b));
      if (rel.blood) {
        var lines = bloodSentences(rel.a, rel.b, rel.blood);
        if (rel.partners) lines[0] = 'They are also related by birth: ' + lines[0];
        out = out.concat(lines);
      }
      if (rel.marriage) {
        var m = rel.marriage;
        if (m.x !== rel.a) out.push(wedSentence(rel.a, m.x));
        if (m.x !== m.y) out = out.concat(bloodSentences(m.x, m.y, m.blood));
        if (m.y !== rel.b) out.push(wedSentence(m.y, rel.b));
      }
      return out;
    }

    /* Finding a person by name: every word typed must be in the name or the years. */
    var index = ids.map(function (id) {
      var p = people[id], key = norm(p.n), words = key.split(' ');
      var surname = words[words.length - 1] || '';
      return { id: id, key: key, words: words, years: norm(p.b + ' ' + p.d), surname: surname,
               sort: surname + ' ' + key + ' ' + p.b };
    }).sort(function (x, y) { return x.sort < y.sort ? -1 : x.sort > y.sort ? 1 : x.id < y.id ? -1 : 1; });
    var surnameOf = {};
    index.forEach(function (e) { surnameOf[e.id] = e.surname; });

    function search(query, limit) {
      var tokens = norm(query).split(' ').filter(Boolean), hits = [];
      if (!tokens.length) return { total: 0, items: [] };
      index.forEach(function (e) {
        var score = 0;
        for (var i = 0; i < tokens.length; i++) {
          var t = tokens[i], starts = false;
          for (var w = 0; w < e.words.length; w++) if (e.words[w].indexOf(t) === 0) { starts = true; break; }
          if (starts) score += 2;
          else if (e.key.indexOf(t) >= 0 || e.years.indexOf(t) >= 0) score += 1;
          else return;
        }
        hits.push({ id: e.id, score: score });
      });
      hits.sort(function (x, y) { return y.score - x.score; });          // stable: the A to Z order holds within a score
      return { total: hits.length, items: hits.slice(0, limit || hits.length).map(function (x) { return x.id; }) };
    }

    var start = has(people, data.start) ? data.start : null;
    if (!start && ids.length) {
      start = ids.slice().sort(function (x, y) { return kidCount(y) - kidCount(x) || (x < y ? -1 : 1); })[0];
    }

    /* How each family joins the tree: the nearest person to the start who carries the family's
       name, and the top of that name's line. */
    function joins() {
      var keys = [], dist = {}, queue = [start], at = 0;
      ids.forEach(function (id) { people[id].f.forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); });
      if (!start) return [];
      dist[start] = 0;
      while (at < queue.length) {
        var x = queue[at++];
        var next = [];
        (asChild[x] || []).forEach(function (u) { next = next.concat(u.partners); });
        next = next.concat(partnersOf(x));
        (asPartner[x] || []).forEach(function (u) { next = next.concat(u.kids); });
        next.forEach(function (y) { if (!has(dist, y)) { dist[y] = dist[x] + 1; queue.push(y); } });
      }
      var order = queue.concat(index.map(function (e) { return e.id; }).filter(function (id) { return !has(dist, id); }));
      return keys.map(function (key) {
        var name = norm(key), gate = null, loose = null, count = 0;
        order.forEach(function (id) {
          if (people[id].f.indexOf(key) < 0) return;
          count++;
          if (!loose) loose = id;
          if (!gate && surnameOf[id] === name) gate = id;
        });
        gate = gate || loose;
        var top = gate, seen = {}, moved = true;
        seen[top] = true;
        while (moved) {
          moved = false;
          parentGroups(top).forEach(function (g) {
            g.parents.forEach(function (p) {
              if (!moved && !seen[p] && surnameOf[p] === name) { top = p; seen[p] = true; moved = true; }
            });
          });
        }
        return { key: key, label: key.charAt(0).toUpperCase() + key.slice(1), count: count, gateway: gate,
                 top: top, far: has(dist, gate) ? queue.indexOf(gate) : Infinity };
      }).sort(function (x, y) { return x.far === y.far ? (x.key < y.key ? -1 : 1) : x.far - y.far; });
    }

    return { people: people, ids: ids, unions: unions, start: start, parentGroups: parentGroups, familiesOf: familiesOf,
             kidCount: kidCount, partnersOf: partnersOf, unionOf: unionOf, life: life, ancestors: ancestors,
             relate: relate, describe: describe, search: search, joins: joins, nameOf: nameOf, namesOf: namesOf };
  }

  var api = { buildModel: buildModel, kinName: kinName, norm: norm, wedYear: wedYear };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.FamilyTreeExplorer = api;
  if (typeof document === 'undefined') return;

  /* ---------- Part 2: the page ---------- */

  var doc = document;
  /* The namespace for drawing, asked of the browser so that no address appears in this file:
     the site's check (tools/check-build) counts any address in a script as a load from outside. */
  var SVG = (function () { var d = doc.createElement('div'); d.innerHTML = '<svg></svg>'; return d.firstChild.namespaceURI; })();
  var LEFT_OUT = 'People who may be living are left out.';
  /* The site's "has a page" icon (site/src/icons/page.svg, which the build puts beside the style sheet).
     A card shows the person's photo, or this mark when they have a page and no photo, as the list trees do. */
  var PAGE_ICON = 'assets/icons/page.svg';

  function el(tag, attrs) {
    var node = doc.createElement(tag), i, kid;
    for (var k in attrs || {}) if (has(attrs, k) && attrs[k] != null && attrs[k] !== false) node.setAttribute(k, attrs[k]);
    for (i = 2; i < arguments.length; i++) {
      kid = arguments[i];
      if (kid == null || kid === false) continue;
      node.appendChild(typeof kid === 'string' ? doc.createTextNode(kid) : kid);
    }
    return node;
  }
  function all(root, selector) { return Array.prototype.slice.call(root.querySelectorAll(selector)); }
  function kidsOf(node, cls) {
    return Array.prototype.filter.call(node.children, function (c) { return c.classList.contains(cls); });
  }
  function ownCard(li) {
    for (var i = 0; i < li.children.length; i++) {
      var c = li.children[i];
      if (c.classList.contains('tcard') || c.classList.contains('tfocus')) return c;
    }
    return null;
  }
  function clamp(v, lo, hi) { return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function boot() {
    var app = doc.getElementById('tree-app'), stage = doc.getElementById('tree-stage');
    var data = global.FAMILY_TREE;
    if (!app || !stage || !data || !data.people) return;      // the plain-list fallback stays on the page
    var M = buildModel(data);
    if (!M.start) return;

    var fallback = doc.getElementById('tree-fallback');
    var findInput = doc.getElementById('tree-q'), findHits = doc.getElementById('tree-hits');
    var findCount = doc.getElementById('tree-count'), findForm = doc.getElementById('tree-find');
    var backButton = doc.getElementById('tree-back'), startButton = doc.getElementById('tree-start');
    var toFind = doc.getElementById('tree-tofind'), bar = doc.getElementById('tree-bar');
    var joinBox = doc.getElementById('tree-join'), relBox = doc.getElementById('tree-rel');
    var live = doc.getElementById('tree-live');

    var focus = M.start, atStart = true, opened = {}, trail = [], pos = -1, useHistory = true;
    var svg = null, running = [], relAsker = null, notFound = '', drawnAt = '';
    var families = M.joins();

    function reduced() {
      return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
    function isWide() { return global.getComputedStyle(stage).getPropertyValue('--tree-wide').trim() === '1'; }
    function say(text) { live.textContent = ''; global.setTimeout(function () { live.textContent = text; }, 50); }

    /* ----- cards ----- */

    function goButton(id, extraClass) {
      var p = M.people[id], years = M.life(id);
      var words = el('span', { 'class': 'tw' }, el('span', { 'class': 'n' }, p.n));
      if (years) { words.appendChild(doc.createTextNode(' ')); words.appendChild(el('span', { 'class': 'y' }, years)); }
      return el('button', { type: 'button', 'class': 'tgo' + (extraClass ? ' ' + extraClass : ''), 'data-go': id },
        p.p ? el('img', { src: p.p, alt: '', width: 44, height: 44 }) :
          p.u ? el('img', { 'class': 'tic', src: PAGE_ICON, alt: '', width: 28, height: 28 }) : null, words);
    }
    function toggle(key, open, text, label, dir) {
      return el('button', { type: 'button', 'class': 'ttog ' + dir, 'data-tog': key, 'aria-expanded': open ? 'true' : 'false',
                            'aria-label': label },
        el('span', { 'class': 'tarrow', 'aria-hidden': 'true' }), text);
    }
    function ghost(text) {
      return el('div', { 'class': 'tcard tghost' },
        el('span', { 'class': 'tw' }, el('span', { 'class': 'n' }, text), ' ', el('span', { 'class': 'y' }, LEFT_OUT)));
    }
    function wedText(fam) { return fam.m.length ? 'Married ' + fam.m.join(' or ') : ''; }

    /* A person with their parents above them, when that branch is open. `below` lists the people
       under them on this line, so that a loop in the data shows a person once and stops. */
    function anode(id, key, below, cls, tag) {
      var groups = M.parentGroups(id), again = below.indexOf(id) >= 0;
      var open = !!opened[key] && groups.length > 0 && !again;
      var li = el(tag || 'li', { 'class': 'tn anode' + (open ? ' open' : '') + (cls ? ' ' + cls : '') });
      if (open) markRailed(li, li.appendChild(parentsBlock(id, key, below.concat(id))));
      var card = el('div', { 'class': 'tcard', 'data-id': id });
      if (groups.length && !again) {
        card.appendChild(toggle(key, open, open ? 'Hide parents' : 'Parents',
          (open ? 'Hide the parents of ' : 'Show the parents of ') + M.nameOf(id), 'up'));
      }
      card.appendChild(goButton(id));
      li.appendChild(card);
      return li;
    }
    function markRailed(li, block) {       // lets the stylesheet line a stacked set of parents up with their child
      if (block.classList.contains('multi')) li.classList.add('pmulti');
      if (block.classList.contains('has-open')) li.classList.add('popen');
    }
    function parentsBlock(id, key, below) {
      var box = el('div', { 'class': 'tpar' }), anyOpen = false;
      M.parentGroups(id).forEach(function (g, i) {
        var list = el('ul', { 'class': 'tlist tcouple', 'aria-label': (i ? 'Also recorded as parents of ' : 'Parents of ') + M.nameOf(id) });
        g.parents.forEach(function (pid) {
          var node = anode(pid, key + '/' + g.union.id + ':' + pid, below);
          if (node.classList.contains('open')) { list.classList.add('has-open'); anyOpen = true; }
          list.appendChild(node);
        });
        if (g.ghosts) {
          list.appendChild(el('li', { 'class': 'tn' },
            ghost(g.ghosts === 1 ? 'A parent is not shown' : g.ghosts + ' parents are not shown')));
        }
        box.appendChild(el('div', { 'class': 'tpgroup' },
          i ? el('p', { 'class': 'tlabel' }, 'Also recorded as parents')
            : below.length > 1 ? el('p', { 'class': 'tlabel tof' }, 'Parents of ' + M.nameOf(id)) : null, list));
      });
      if (anyOpen) box.classList.add('has-open');
      if (box.children.length > 1) box.classList.add('multi');
      return box;
    }

    /* A person with their own family under them, when that branch is open. */
    function dnode(id, key, above) {
      var fams = M.familiesOf(id), again = above.indexOf(id) >= 0;
      var open = !!opened[key] && fams.length > 0 && !again;
      var li = el('li', { 'class': 'tn dnode' + (open ? ' open' : '') });
      var card = el('div', { 'class': 'tcard', 'data-id': id });
      card.appendChild(goButton(id));
      if (fams.length && !again) {
        var n = M.kidCount(id);
        card.appendChild(toggle(key, open, open ? 'Hide' : n ? plural(n, 'child', 'children') : 'Family',
          (open ? 'Hide the family of ' : 'Show the family of ') + M.nameOf(id), 'down'));
      }
      li.appendChild(card);
      if (open) {
        var fam = el('div', { 'class': 'tfam' });
        fams.forEach(function (f) { fam.appendChild(section(id, f, fams.length > 1, key, above.concat(id), false)); });
        li.appendChild(fam);
      }
      return li;
    }
    function childrenLabel(fam, several) {
      if (!several) return 'Children';
      if (fam.partners.length) return 'Children with ' + M.namesOf(fam.partners);
      return fam.ghosts ? 'Children with a partner who is not shown' : 'Children, other parent not recorded';
    }
    /* One of a person's families: the partner (unless it is drawn beside the centre), then the children. */
    function section(id, fam, several, key, above, partnerIsDrawn) {
      var box = el('div', { 'class': 'tsec' + (partnerIsDrawn ? ' lead' : '') });
      var others = partnerIsDrawn ? fam.partners.slice(1) : fam.partners;   // beside the centre there is room for one
      if (others.length || (!partnerIsDrawn && fam.ghosts)) {
        var list = el('ul', { 'class': 'tlist tmore', 'aria-label': 'Partner of ' + M.nameOf(id) });
        others.forEach(function (pid) {
          list.appendChild(el('li', { 'class': 'tn' },
            wedText(fam) ? el('p', { 'class': 'tlabel' }, wedText(fam)) : null,
            el('div', { 'class': 'tcard', 'data-id': pid }, goButton(pid))));
        });
        if (fam.ghosts && !fam.partners.length) list.appendChild(el('li', { 'class': 'tn' }, ghost('A partner is not shown')));
        box.appendChild(list);
      }
      if (fam.kids.length || fam.h) {
        var label = childrenLabel(fam, several);
        box.appendChild(el(above.length > 1 ? 'p' : 'h3', { 'class': 'tlabel tkidlabel' }, label));
        var kids = el('ul', { 'class': 'tlist tkids', 'aria-label': label + (several ? '' : ' of ' + M.nameOf(id)) });
        kids.style.setProperty('--n', String(Math.max(2, fam.kids.length)));   /* a small family stays under the centre */
        fam.kids.forEach(function (kid) { kids.appendChild(dnode(kid, key + '/' + fam.union.id + ':' + kid, above)); });
        if (fam.kids.length) box.appendChild(kids);
        if (fam.h) {
          box.appendChild(el('p', { 'class': 'tnote' },
            (fam.hUnsure ? 'At least ' : '') + fam.h + (fam.kids.length ? ' more' : '') +
            (fam.h === 1 ? ' child is' : ' children are') + ' not shown. This site leaves out people who may be living.'));
        }
      }
      return box;
    }

    function focusCard() {
      var p = M.people[focus], years = M.life(focus);
      var words = el('div', { 'class': 'tw' },
        el('h3', { 'class': 'n' }, el('span', { 'class': 'vh' }, 'At the centre: '), p.n),
        years ? el('p', { 'class': 'y' }, years) : null);
      var acts = el('p', { 'class': 'tact' },
        p.u ? el('a', { href: p.u, 'aria-label': 'Open the page for ' + p.n },
          el('img', { 'class': 'tic', src: PAGE_ICON, alt: '', width: 24, height: 24 }), 'Open this person\u2019s page') : null,
        M.ids.length > 1 ? el('button', { type: 'button', id: 'tree-ask' }, 'How is this person related to someone else?') : null);
      return el('div', { 'class': 'tfocus', id: 'tree-focus', tabindex: '-1', 'data-id': focus },
        el('div', { 'class': 'twho' }, p.p ? el('img', { src: p.p, alt: '', width: 88, height: 88 }) : null, words), acts);
    }

    function render() {
      var fams = M.familiesOf(focus), groups = M.parentGroups(focus);
      var lead = fams.length && (fams[0].partners.length || fams[0].ghosts) ? fams[0] : null;
      stage.textContent = '';
      svg = doc.createElementNS(SVG, 'svg');
      svg.setAttribute('class', 'tsvg');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');
      stage.appendChild(svg);
      stage.appendChild(el('h2', { 'class': 'vh' }, 'The tree around ' + M.nameOf(focus)));
      if (notFound) stage.appendChild(el('p', { 'class': 'tmissing' }, notFound));

      var mid = el('div', { 'class': 'tmid' + (lead ? '' : ' solo') });
      var me = el('div', { 'class': 'tn anode is-focus' + (groups.length ? ' open' : '') });
      if (groups.length) {
        me.appendChild(el('h3', { 'class': 'tlabel tparlabel' }, 'Parents'));
        markRailed(me, me.appendChild(parentsBlock(focus, 'a', [focus])));
      }
      me.appendChild(focusCard());
      mid.appendChild(me);
      if (lead) {
        var side;
        if (lead.partners.length) {
          side = anode(lead.partners[0], 'p', [focus], 'is-partner', 'div');
        } else {
          side = el('div', { 'class': 'tn is-partner' }, ghost('A partner is not shown'));
        }
        if (side.classList.contains('open')) mid.classList.add('pair');
        side.insertBefore(el('h3', { 'class': 'tlabel twed' },
          wedText(lead) ? el('span', { 'class': 'vh' }, 'Partner. ') : null, wedText(lead) || 'Partner'), side.firstChild);
        if (wedText(lead)) side.setAttribute('data-wed', wedText(lead));
        mid.appendChild(side);
      }
      stage.appendChild(mid);

      if (fams.length) {
        var down = el('div', { 'class': 'tdown' + (fams.length > 1 ? ' several' : '') });
        fams.forEach(function (fam, i) {
          var sec = section(focus, fam, fams.length > 1, 'd', [focus], fam === lead);
          if (i === 0) sec.classList.add('lead');
          if (sec.children.length) down.appendChild(sec);
        });
        if (down.children.length) stage.appendChild(down);
      }
      if (fams.ghostOnly) {
        stage.appendChild(el('p', { 'class': 'tnote tghosts' },
          (fams.ghostOnly === 1 ? 'A partner is' : fams.ghostOnly + ' partners are') + ' not shown. ' + LEFT_OUT));
      }
      if (!groups.length && !fams.length && !fams.ghostOnly) {
        stage.appendChild(el('p', { 'class': 'tnone' },
          'The tree shows no parents, partner or children for ' + M.nameOf(focus) + '.'));
      }
      drawLines();
    }

    /* ----- the lines, drawn from where the cards really are ----- */

    function sizeNow() { return stage.offsetWidth + 'x' + stage.offsetHeight; }
    function drawLines() {
      if (!svg) return;
      drawnAt = sizeNow();
      var S = stage.getBoundingClientRect(), single = [], double = [];
      var rem = parseFloat(global.getComputedStyle(doc.documentElement).fontSize) || 16;
      var k = rem * 0.6, wide = isWide();
      function box(node) {
        var r = node.getBoundingClientRect();
        return { l: r.left - S.left, r: r.right - S.left, t: r.top - S.top, b: r.bottom - S.top,
                 cx: (r.left + r.right) / 2 - S.left, cy: (r.top + r.bottom) / 2 - S.top };
      }
      function f(n) { return Math.round(n * 2) / 2; }
      function line(list, pts) {
        var d = 'M' + f(pts[0]) + ' ' + f(pts[1]);
        for (var i = 2; i < pts.length; i += 2) d += 'L' + f(pts[i]) + ' ' + f(pts[i + 1]);
        list.push(d);
      }
      function rowsOf(list) {
        var rows = [];
        kidsOf(list, 'tn').forEach(function (li) {
          var card = ownCard(li);
          if (!card) return;
          var b = box(card), row = rows[rows.length - 1];
          if (!row || Math.abs(row.top - b.t) > 4) rows.push(row = { top: b.t, cards: [] });
          row.cards.push(b);
        });
        return rows;
      }
      function itemsOf(container) {
        var items = [];
        kidsOf(container, 'tsec').forEach(function (sec) {
          kidsOf(sec, 'tmore').forEach(function (list) {
            kidsOf(list, 'tn').forEach(function (li) { var c = ownCard(li); if (c) items.push({ wed: c }); });
          });
          kidsOf(sec, 'tkids').forEach(function (list) { items.push({ list: list }); });
        });
        return items;
      }
      /* A rail down the left with a tick to each partner and child (or a bar over a row of children). */
      function hang(x, y0, items) {
        var end = y0;
        items.forEach(function (it) {
          if (it.wed) {
            var c = box(it.wed);
            line(double, [x, c.cy, c.l, c.cy]);
            end = Math.max(end, c.cy);
            return;
          }
          var rows = rowsOf(it.list);
          var across = rows.some(function (r) { return r.cards.length > 1; });
          rows.forEach(function (r) {
            if (across) {
              var y = r.top - k;
              line(single, [x, y, r.cards[r.cards.length - 1].cx, y]);
              r.cards.forEach(function (c) { line(single, [c.cx, y, c.cx, c.t]); });
              end = Math.max(end, y);
            } else {
              line(single, [x, r.cards[0].cy, r.cards[0].l, r.cards[0].cy]);
              end = Math.max(end, r.cards[0].cy);
            }
          });
        });
        if (end > y0) line(single, [x, y0, x, end]);
      }

      /* parents above their child, wherever a branch is open */
      all(stage, '.anode.open').forEach(function (li) {
        var card = ownCard(li), block = kidsOf(li, 'tpar')[0];
        if (!card || !block) return;
        var c = box(card), railTop = null;
        kidsOf(block, 'tpgroup').forEach(function (group) {
          var list = kidsOf(group, 'tcouple')[0];
          if (!list) return;
          var cards = kidsOf(list, 'tn').map(ownCard).filter(Boolean).map(box);
          if (!cards.length) return;
          if (global.getComputedStyle(list).flexDirection.indexOf('row') === 0) {
            var x0 = cards[0].cx, y0 = cards[0].b;
            if (cards.length > 1) {
              y0 = (Math.max(cards[0].t, cards[1].t) + Math.min(cards[0].b, cards[1].b)) / 2;
              x0 = (cards[0].r + cards[1].l) / 2;
              for (var i = 0; i + 1 < cards.length; i++) line(double, [cards[i].r, y0, cards[i + 1].l, y0]);
            }
            var x1 = clamp(x0, c.l + 2 * k, c.r - 2 * k);
            if (Math.abs(x1 - x0) < 1) line(single, [x0, y0, x0, c.t]);
            else line(single, [x0, y0, x0, c.t - k, x1, c.t - k, x1, c.t]);
          } else {
            cards.forEach(function (p) {
              line(single, [c.l + k, p.cy, p.l, p.cy]);
              if (railTop === null || p.cy < railTop) railTop = p.cy;
            });
          }
        });
        if (railTop !== null) line(single, [c.l + k, railTop, c.l + k, c.t]);
      });

      /* the centre: partner beside, children below */
      var focusEl = doc.getElementById('tree-focus'), down = kidsOf(stage, 'tdown')[0];
      var side = all(stage, '.is-partner')[0], sideCard = side && ownCard(side);
      var tag = null;
      if (focusEl) {
        var F = box(focusEl), P = sideCard && box(sideCard);
        if (wide) {
          var from = { x: F.cx, y: F.b };
          if (P && P.l >= F.r - 1) {
            var y = clamp(P.cy, F.t + k, F.b - k);
            line(double, [F.r, y, P.l, y]);
            from = { x: (F.r + P.l) / 2, y: y };
            if (side.getAttribute('data-wed')) tag = { x: from.x, y: y, text: side.getAttribute('data-wed'), room: P.l - F.r };
          }
          var secs = down ? kidsOf(down, 'tsec') : [];
          var leadList = secs.length ? kidsOf(secs[0], 'tkids')[0] : null;
          var rows = leadList ? rowsOf(leadList) : [];
          var D = down ? box(down) : null;
          if (rows.length) {
            var lane = Math.max(D.l + rem * 0.9, rows.reduce(function (x, r) { return Math.min(x, r.cards[0].l); }, Infinity) - rem);
            var ys = rows.map(function (r) { return r.top - k; });
            line(single, [from.x, from.y, from.x, ys[0]]);
            rows.forEach(function (r, i) {
              var x1 = r.cards[0].cx, x2 = r.cards[r.cards.length - 1].cx;
              if (i === 0) { x1 = Math.min(x1, from.x); x2 = Math.max(x2, from.x); }
              if (rows.length > 1) x1 = lane;
              line(single, [x1, ys[i], x2, ys[i]]);
              r.cards.forEach(function (c) { line(single, [c.cx, ys[i], c.cx, c.t]); });
            });
            if (rows.length > 1) line(single, [lane, ys[0], lane, ys[ys.length - 1]]);
          }
          if (secs.length > 1) {
            var others = secs.slice(1);
            var rail = D.l + rem * 0.25, turn = F.b + k * 0.7, startX = F.l + 2 * k, items = [];
            others.forEach(function (sec) {
              kidsOf(sec, 'tmore').forEach(function (list) {
                kidsOf(list, 'tn').forEach(function (li) { var c = ownCard(li); if (c) items.push({ wed: c }); });
              });
              kidsOf(sec, 'tkids').forEach(function (list) { items.push({ list: list }); });
            });
            line(single, [startX, F.b, startX, turn, rail, turn]);
            hang(rail, turn, items);
          }
        } else {
          var items2 = [];
          if (sideCard) items2.push({ wed: sideCard });
          if (down) items2 = items2.concat(itemsOf(down));
          hang(F.l + k, F.b, items2);
        }
      }

      /* a family opened in place under a child */
      all(stage, 'li.dnode.open').forEach(function (li) {
        var card = ownCard(li), fam = kidsOf(li, 'tfam')[0];
        if (!card || !fam) return;
        var c = box(card);
        hang(c.l + k, c.b, itemsOf(fam));
      });

      while (svg.firstChild) svg.removeChild(svg.firstChild);
      svg.setAttribute('width', Math.ceil(S.width));
      svg.setAttribute('height', Math.ceil(S.height));
      function path(d, cls) {
        if (!d.length) return;
        var p = doc.createElementNS(SVG, 'path');
        p.setAttribute('d', d.join(''));
        p.setAttribute('class', cls);
        svg.appendChild(p);
      }
      path(double, 'tline wed');
      path(double, 'tline wed-in');
      path(single, 'tline');
      if (tag) {
        var text = doc.createElementNS(SVG, 'text');
        text.setAttribute('class', 'ttag');
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('dominant-baseline', 'central');
        text.textContent = tag.text;
        svg.appendChild(text);
        var width = text.getComputedTextLength ? text.getComputedTextLength() : 0;
        var fits = width && width + rem < tag.room;
        text.setAttribute('x', f(tag.x));
        text.setAttribute('y', f(fits ? tag.y : tag.y - rem * 1.1));
        if (fits) {
          var back = doc.createElementNS(SVG, 'rect');
          back.setAttribute('class', 'ttag-back');
          back.setAttribute('x', f(tag.x - width / 2 - rem * 0.3));
          back.setAttribute('y', f(tag.y - rem * 0.75));
          back.setAttribute('width', f(width + rem * 0.6));
          back.setAttribute('height', f(rem * 1.5));
          svg.insertBefore(back, text);
        }
      }
    }

    /* ----- moving: show where each card went, unless asked for less motion ----- */

    function snapshot() {
      var map = {};
      all(stage, '[data-id]').forEach(function (node) {
        var id = node.getAttribute('data-id');
        if (!map[id]) map[id] = node.getBoundingClientRect();
      });
      return map;
    }
    function settle() {
      running.forEach(function (a) { try { a.finish(); } catch (e) { /* already done */ } });
      running = [];
    }
    function play(before) {
      if (!before || reduced() || !stage.animate) return;
      var seen = {}, tall = global.innerHeight || 800;
      function run(node, frames, options) {
        var a = node.animate(frames, options);
        running.push(a);
      }
      all(stage, '[data-id]').forEach(function (node) {
        var id = node.getAttribute('data-id'), was = seen[id] ? null : before[id], now = node.getBoundingClientRect();
        seen[id] = true;
        if (!was) {
          run(node, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 160, easing: 'ease-out', fill: 'backwards' });
          return;
        }
        var dx = was.left - now.left, dy = clamp(was.top - now.top, -tall, tall);
        var sx = was.width / now.width, sy = was.height / now.height;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) return;
        if (sx < 0.6 || sx > 1.7 || sy < 0.6 || sy > 1.7) { sx = 1; sy = 1; }
        run(node, [{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ',' + sy + ')' }, { transform: 'none' }],
          { duration: 380, easing: 'cubic-bezier(.2,.7,.3,1)' });
      });
      run(svg, [{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: 620, easing: 'ease-out' });
      all(stage, '.tlabel, .tnote, .tnone').forEach(function (node) {
        run(node, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 160, easing: 'ease-out', fill: 'backwards' });
      });
    }
    function bringIntoView() {
      var card = doc.getElementById('tree-focus');
      if (!card) return;
      var r = card.getBoundingClientRect(), tall = global.innerHeight || 800;
      var top = bar.getBoundingClientRect().height + 12;
      if (r.top >= top && r.bottom <= tall - 8) return;
      global.scrollBy(0, r.top - Math.max(top, Math.min((tall - r.height) / 3, tall * 0.3)));
    }

    /* ----- going to a person, and getting back ----- */

    function urlFor(id, start) { return global.location.pathname + (start ? '' : '?person=' + encodeURIComponent(id)); }
    function record(replace) {
      var state = { person: focus, start: atStart, pos: pos };
      if (!useHistory) return;
      try {
        global.history[replace ? 'replaceState' : 'pushState'](state, '', urlFor(focus, atStart));
      } catch (e) {
        try { global.history[replace ? 'replaceState' : 'pushState'](state, ''); } catch (e2) { useHistory = false; }
      }
    }
    function show(id, start, moveFocus, scroll) {
      var before = svg ? snapshot() : null;
      settle();
      focus = id;
      atStart = !!start;
      opened = {};
      if (atStart && isWide()) opened.p = true;        // the opening picture: both partners' parents
      render();
      updateBar();
      renderJoin();
      if (scroll) bringIntoView();
      play(before);
      if (moveFocus) {
        var card = doc.getElementById('tree-focus');
        if (card) card.focus({ preventScroll: true });
      }
    }
    function go(id, start) {
      if (!has(M.people, id)) return;
      notFound = '';
      trail = trail.slice(0, pos + 1);
      trail.push({ id: id, start: !!start });
      pos = trail.length - 1;
      show(id, start, true, true);
      record(false);
    }
    function back() {
      if (pos <= 0) return;
      if (useHistory) { global.history.back(); return; }
      pos--;
      show(trail[pos].id, trail[pos].start, true, true);
    }
    function updateBar() {
      var prev = pos > 0 ? trail[pos - 1] : null;
      backButton.hidden = !prev;
      backButton.textContent = '';
      if (prev) {
        backButton.appendChild(el('span', { 'class': 'tb1' }, '\u2190 Back'));
        backButton.appendChild(el('span', { 'class': 'tb2' }, ' to ' + M.nameOf(prev.id)));
      }
      startButton.hidden = atStart;
      bar.hidden = backButton.hidden && startButton.hidden && toFind.hidden;
    }
    function toggleBranch(key) {
      var before = snapshot(), wasOpen = !!opened[key];
      if (wasOpen) {
        Object.keys(opened).forEach(function (k) { if (k === key || k.indexOf(key + '/') === 0) delete opened[k]; });
      } else opened[key] = true;
      settle();
      render();
      play(before);
      var button = null;
      all(stage, '[data-tog]').forEach(function (b) { if (b.getAttribute('data-tog') === key) button = b; });
      if (button) {
        button.focus({ preventScroll: true });
        var label = button.getAttribute('aria-label');
        say(wasOpen ? label.replace(/^Show/, 'Hidden:') : label.replace(/^Hide/, 'Showing'));
      }
    }

    /* ----- finding a person by name ----- */

    function finder(input, list, count, idle, pick) {
      function clear() { list.textContent = ''; list.hidden = true; }
      function update() {
        var q = input.value.replace(/^\s+|\s+$/g, ''), found = M.search(q, 8);
        clear();
        if (!q) { count.textContent = idle; return; }
        if (!found.total) { count.textContent = 'Nobody in the tree matches \u201c' + q + '\u201d.'; return; }
        count.textContent = found.total > found.items.length
          ? plural(found.total, 'person matches', 'people match') + '. Here are the first ' + found.items.length + ': type more of the name to see fewer.'
          : plural(found.total, 'person matches', 'people match') + '.';
        found.items.forEach(function (id) { list.appendChild(el('li', null, goButton(id, 'thit'))); });
        list.hidden = false;
      }
      input.addEventListener('input', update);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && input.value) { input.value = ''; update(); e.stopPropagation(); }
        if (e.key === 'ArrowDown' && list.firstChild) { list.firstChild.firstChild.focus(); e.preventDefault(); }
      });
      list.addEventListener('keydown', function (e) {
        var li = e.target.parentNode;
        if (e.key === 'ArrowDown' && li.nextSibling) { li.nextSibling.firstChild.focus(); e.preventDefault(); }
        if (e.key === 'ArrowUp') { (li.previousSibling ? li.previousSibling.firstChild : input).focus(); e.preventDefault(); }
      });
      list.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-go]') : null;
        if (!b) return;
        e.stopPropagation();
        var id = b.getAttribute('data-go');
        input.value = '';
        update();
        pick(id);
      });
      return {
        first: function () { var b = list.querySelector('[data-go]'); return b ? b.getAttribute('data-go') : null; },
        reset: function () { input.value = ''; update(); }
      };
    }

    /* ----- how the families join, and how two people are related ----- */

    function renderJoin() {
      joinBox.hidden = !atStart;
      joinBox.textContent = '';
      if (!atStart) return;
      joinBox.appendChild(el('h2', { id: 'tree-join-h' }, 'How the families join'));
      joinBox.appendChild(el('p', null, 'The tree opens at ' + M.nameOf(M.start) +
        (families.length ? '. Press a family to see how it joins the others.' : '.')));
      if (!families.length) return;
      var list = el('ul', { 'class': 'tfams' });
      families.forEach(function (fam) {
        list.appendChild(el('li', null, el('button', { type: 'button', 'data-family': fam.key }, fam.label)));
      });
      joinBox.appendChild(list);
    }

    function chainCard(id, cls) {
      return el('li', { 'class': cls || null }, el('div', { 'class': 'tcard', 'data-id': id }, goButton(id)));
    }
    function leg(line, endId, wedId, label) {
      var list = el('ol', { 'class': 'tleg', 'aria-label': label });
      line.forEach(function (id) { list.appendChild(chainCard(id, id === endId ? 'tend' : '')); });
      if (wedId) list.appendChild(chainCard(wedId, 'twedded tend'));
      return list;
    }
    function chain(rel) {
      var link = rel.blood || (rel.marriage && rel.marriage.blood);
      var box = el('div', { 'class': 'tchain' });
      if (!link) {                                     // partners and nothing more
        box.appendChild(el('ol', { 'class': 'tleg', 'aria-label': 'The two partners' },
          chainCard(rel.a, 'tend'), chainCard(rel.b, 'twedded tend')));
        return box;
      }
      var x = rel.marriage ? rel.marriage.x : rel.a, y = rel.marriage ? rel.marriage.y : rel.b;
      var top = el('ul', { 'class': 'tlist tapex', 'aria-label': 'Where the two lines meet' });
      link.apex.forEach(function (id) { top.appendChild(chainCard(id, id === rel.a || id === rel.b ? 'tend' : '')); });
      box.appendChild(top);
      var legs = el('div', { 'class': 'tlegs' });
      var a = leg(link.legA.slice(1), rel.a, x !== rel.a ? rel.a : null, 'Down to ' + M.nameOf(rel.a));
      var b = leg(link.legB.slice(1), rel.b, y !== rel.b ? rel.b : null, 'Down to ' + M.nameOf(rel.b));
      if (a.children.length) legs.appendChild(a);
      if (b.children.length) legs.appendChild(b);
      if (legs.children.length === 2) legs.classList.add('two');
      if (legs.children.length) box.appendChild(legs);
      return box;
    }
    function openRel(heading, body) {
      relBox.textContent = '';
      relBox.appendChild(el('h2', { id: 'tree-rel-h' }, heading));
      body.forEach(function (node) { if (node) relBox.appendChild(node); });
      relBox.hidden = false;
      var r = relBox.getBoundingClientRect(), top = bar.getBoundingClientRect().height + 8;
      if (r.top < top || r.top > (global.innerHeight || 800) * 0.6) global.scrollBy(0, r.top - top);
      relBox.focus({ preventScroll: true });
    }
    function closeRel() {
      relBox.hidden = true;
      relBox.textContent = '';
      var target = (relAsker && doc.contains(relAsker) ? relAsker : null) || doc.getElementById('tree-ask') || doc.getElementById('tree-focus');
      relAsker = null;
      if (target) target.focus();
    }
    function relButtons(askAgainFor) {
      return el('p', { 'class': 'tact' },
        askAgainFor ? el('button', { type: 'button', 'data-ask': askAgainFor }, 'Ask about someone else') : null,
        el('button', { type: 'button', 'data-close': 'rel' }, 'Close'));
    }
    function askRelated(a) {
      var input = el('input', { type: 'search', id: 'tree-q2', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false',
                                'aria-describedby': 'tree-count2' });
      var count = el('p', { 'class': 'hint', id: 'tree-count2', role: 'status' }, 'Type part of a name, or a year.');
      var hits = el('ul', { 'class': 'thits', hidden: 'hidden' });
      var form = el('form', { 'class': 'find tree-find', role: 'search' },
        el('label', { 'for': 'tree-q2' }, 'Find the other person'), el('div', { 'class': 'find-row' }, input), count, hits);
      var quick = [], seen = {};
      seen[a] = true;
      [M.start].concat(trail.slice().reverse().map(function (t) { return t.id; })).forEach(function (id) {
        if (!seen[id] && quick.length < 4) { seen[id] = true; quick.push(id); }
      });
      var picks = null;
      if (quick.length) {
        picks = el('ul', { 'class': 'thits tquick', 'aria-label': 'People you have looked at' });
        quick.forEach(function (id) { picks.appendChild(el('li', null, goButton(id, 'thit'))); });
      }
      openRel('How is ' + M.nameOf(a) + ' related to someone else?',
        [form, picks ? el('p', { 'class': 'hint' }, 'Or choose someone you have looked at:') : null, picks, relButtons(null)]);
      var f2 = finder(input, hits, count, 'Type part of a name, or a year.', function (id) { answerRelated(a, id); });
      form.addEventListener('submit', function (e) { e.preventDefault(); var id = f2.first(); if (id) answerRelated(a, id); });
      if (picks) picks.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-go]') : null;
        if (!b) return;
        e.stopPropagation();
        answerRelated(a, b.getAttribute('data-go'));
      });
      input.focus({ preventScroll: true });
    }
    function sentences(lines) {
      return lines.map(function (text, i) {
        return el('p', { 'class': i ? null : 'tsay' }, i ? text : el('strong', null, text));
      });
    }
    function answerRelated(a, b) {
      var rel = M.relate(a, b);
      var body = sentences(M.describe(rel));
      if (rel.kind !== 'same' && rel.kind !== 'none') {
        body.push(chain(rel));
        body.push(el('p', { 'class': 'hint' }, 'Press anyone here to put them at the centre of the tree.'));
      }
      body.push(relButtons(a));
      openRel('How they are related', body);
    }
    function showFamily(key) {
      var fam = null;
      families.forEach(function (x) { if (x.key === key) fam = x; });
      if (!fam || !fam.gateway) return;
      var body, rel = M.relate(fam.gateway, M.start);
      if (rel.kind === 'same') {
        body = sentences([M.nameOf(M.start) + ', where the tree opens, is ' + article(fam.label) + fam.label + '.']);
      } else {
        body = sentences(M.describe(rel));
        if (rel.kind !== 'none') body.push(chain(rel));
      }
      if (fam.top !== fam.gateway) {
        body.push(el('p', { 'class': 'tline-top' }, 'The ' + fam.label + ' name goes back in this tree to:'));
        body.push(el('ul', { 'class': 'thits' }, el('li', null, goButton(fam.top, 'thit'))));
      } else if (rel.kind === 'same' || rel.kind === 'none') {
        body.push(el('ul', { 'class': 'thits' }, el('li', null, goButton(fam.gateway, 'thit'))));
      }
      body.push(el('p', { 'class': 'hint' }, 'Press anyone here to put them at the centre of the tree.'));
      body.push(relButtons(null));
      openRel('How the ' + fam.label + ' family joins', body);
    }

    /* ----- wiring ----- */

    var mainFinder = finder(findInput, findHits, findCount, 'Type part of a name, or a year.', function (id) { go(id, false); });
    findForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var id = mainFinder.first();
      if (id) { mainFinder.reset(); go(id, false); }
    });
    backButton.addEventListener('click', back);
    startButton.addEventListener('click', function () { go(M.start, true); });
    toFind.addEventListener('click', function () {
      findInput.focus({ preventScroll: true });
      var r = findForm.getBoundingClientRect();
      if (r.top < 0 || r.bottom > (global.innerHeight || 800)) global.scrollBy(0, r.top - 8);
    });
    app.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('button') : null;
      if (!t || !app.contains(t)) return;
      if (t.id === 'tree-ask') { relAsker = null; askRelated(focus); return; }
      if (t.hasAttribute('data-tog')) { toggleBranch(t.getAttribute('data-tog')); return; }
      if (t.hasAttribute('data-family')) { relAsker = t; showFamily(t.getAttribute('data-family')); return; }
      if (t.hasAttribute('data-ask')) { askRelated(t.getAttribute('data-ask')); return; }
      if (t.hasAttribute('data-close')) { closeRel(); return; }
      if (t.hasAttribute('data-go')) go(t.getAttribute('data-go'), false);
    });
    relBox.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeRel(); });
    global.addEventListener('popstate', function (e) {
      var st = e.state;
      if (!st || !has(M.people, st.person)) return;
      if (typeof st.pos === 'number' && trail[st.pos] && trail[st.pos].id === st.person) pos = st.pos;
      notFound = '';
      show(st.person, st.start, true, true);
    });
    var waiting = 0;
    /* Lines are measured from the cards, so they are drawn again when the tree changes size under them
       (a turned phone, a dragged window, a late font), and only then. */
    function relayout() {
      if (waiting) return;
      waiting = (global.requestAnimationFrame || global.setTimeout)(function () {
        waiting = 0;
        if (drawnAt === sizeNow()) return;      /* our own redraw, already measured: leave the cards moving */
        settle();
        drawLines();
      }, 50);
    }
    global.addEventListener('resize', relayout);
    /* "Find a person" joins the bar once the find box has scrolled out of sight */
    if (global.IntersectionObserver) {
      new global.IntersectionObserver(function (entries) {
        toFind.hidden = entries[entries.length - 1].isIntersecting;
        updateBar();
      }).observe(findInput);
    } else toFind.hidden = false;
    if (global.ResizeObserver) new global.ResizeObserver(relayout).observe(stage);

    /* ----- first view: ?person=<id>, or how the families join ----- */

    var asked = null, match = /[?&]person=([^&#]*)/.exec(global.location.search || '');
    if (match) {
      try { asked = decodeURIComponent(match[1].replace(/\+/g, ' ')); } catch (e) { asked = match[1]; }
    }
    if (asked && !has(M.people, asked)) {
      notFound = 'That person is not in the tree. People who may be living are left out. The tree has opened at ' + M.nameOf(M.start) + ' instead.';
      asked = null;
    }
    if (fallback) fallback.hidden = true;
    app.hidden = false;
    trail = [{ id: asked || M.start, start: !asked }];
    pos = 0;
    show(asked || M.start, !asked, false, false);
    record(true);
    if (asked) bringIntoView();
    api.page = { model: M, go: go, state: function () { return { focus: focus, atStart: atStart, opened: Object.keys(opened), pos: pos }; } };
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
