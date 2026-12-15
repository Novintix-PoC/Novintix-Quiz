/* Quiz Live: moving from the old (Cloudflare) site to the new (Azure) site. Admin only.
   Old site: "Move to the new site": download all data, and send every old link to the new site.
   New site: "Bring in old data": upload that file, check what will happen, bring it in. Exposes window.QLMove. */
(function () {
  window.QLMove = {
    create({ h, mount, app, pageHead, token, toast }) {
      const authed = (path, opts = {}) => fetch(path, { ...opts, headers: { ...(opts.headers || {}), 'x-host-token': token() } });
      const card = (...kids) => h('section', { class: 'card stack' }, ...kids);
      const err = (t) => h('p', { class: 'err', role: 'alert' }, t);

      // ---------------------------------------------------------------- new site: bring in the old data
      async function bringIn() {
        let text = '', fileName = '', choices = {}, plan = null;
        const box = h('div', { class: 'stack' });
        const file = h('input', { type: 'file', accept: '.ndjson,.json,.txt', 'aria-label': 'Data file from the old site' });
        const status = h('p', { class: 'muted small', role: 'status' });
        file.addEventListener('change', async () => {
          const f = file.files[0]; if (!f) return;
          fileName = f.name; status.textContent = `Reading ${f.name} (${(f.size / 1048576).toFixed(1)} MB)…`;
          text = await f.text(); choices = {};
          await check();
        });
        async function call(step) {
          const r = await authed(`/api/admin/migrate?step=${step}&choices=${encodeURIComponent(JSON.stringify(choices))}`, { method: 'POST', headers: { 'Content-Type': 'application/x-ndjson' }, body: text });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
          return d;
        }
        async function check() {
          status.textContent = 'Checking the file…';
          try { plan = await call('plan'); status.textContent = ''; paint(); }
          catch (e) { status.textContent = ''; mount(box, err(e.message)); }
        }
        function paint() {
          const p = plan;
          const n = (l) => l.reduce((a, x) => a + x.n, 0);
          const table = (rows) => h('table', { class: 'mv-table' }, h('tbody', null, rows.map((x) => h('tr', null, h('td', null, x.label), h('td', { class: 'num' }, String(x.n))))));
          const pending = p.oldAccounts.filter((a) => !a.match);
          const opts = (a) => [h('option', { value: 'add' }, a.idTaken ? `Add as a new account (${a.id}-old)` : 'Add as a new account'),
            ...p.accountsHere.map((u) => h('option', { value: u.id }, `Same person as ${u.name || u.id}${u.email ? ` · ${u.email}` : ''} (${u.role})`))];
          mount(box,
            card(h('h2', { class: 'card-title' }, `The file: ${fileName}`),
              h('p', { class: 'muted small' }, `${p.records} records${p.exportedAt ? `, downloaded ${new Date(p.exportedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} IST` : ''}.`),
              h('div', { class: 'mv-cols' },
                h('div', null, h('h3', null, `Will be added (${n(p.add)})`), p.add.length ? table(p.add) : h('p', { class: 'muted' }, 'Nothing new: it is all here already.')),
                h('div', null, h('h3', null, `Already here, kept as it is (${n(p.kept)})`), p.kept.length ? table(p.kept) : h('p', { class: 'muted' }, 'None.')))),
            card(h('h2', { class: 'card-title' }, 'Hosts and admins from the old site'),
              p.oldAccounts.length ? null : h('p', { class: 'muted' }, 'The file has no accounts.'),
              p.accounts.merged.filter((a) => a.why === 'same email').length ? h('div', null, h('h3', null, 'Matched by email (their content moves to the account here)'),
                h('ul', null, p.accounts.merged.filter((a) => a.why === 'same email').map((a) => h('li', null, `${a.name || a.oldId} · ${a.email} → ${a.into}`)))) : null,
              pending.length ? h('div', { class: 'stack' }, h('h3', null, 'Choose for each of these'),
                h('p', { class: 'muted small', style: 'margin:0' }, 'No account here has their email. Add them as they were (they keep their quizzes; one without an email needs it added in Manage hosts before they can sign in), or say which account here is the same person (their content moves there).'),
                ...pending.map((a) => {
                  const sel = h('select', { 'aria-label': `What to do with ${a.name || a.id}`, onchange: async (e) => { choices[a.id] = e.target.value; await check(); } }, opts(a));
                  sel.value = choices[a.id] || 'add';
                  return h('div', { class: 'mv-acc' }, h('div', null, h('b', null, a.name || a.id), h('div', { class: 'muted small' }, `${a.id} · ${a.role}${a.email ? ` · ${a.email}` : ' · no email'}${a.hasPassword ? ' · had a password (not brought over)' : ''}`)), sel);
                })) : null),
            card(h('h2', { class: 'card-title' }, 'Bring it in'),
              h('p', { class: 'muted small', style: 'margin:0' }, 'Nothing here is replaced or deleted. You can run this again with a newer file: only what is new is added.'),
              h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
                h('button', { class: 'primary big', onclick: async (e) => {
                  const b = e.currentTarget; b.disabled = true; b.textContent = 'Bringing it in…';
                  try { const r = await call('apply'); toast('Old data brought in'); done(r); }
                  catch (ex) { b.disabled = false; b.textContent = 'Bring it in'; mount(box, err(ex.message)); }
                } }, 'Bring it in'))));
        }
        function done(r) {
          const n = r.add.reduce((a, x) => a + x.n, 0);
          mount(box, card(h('h2', { class: 'card-title' }, '✓ Done'),
            h('p', null, `${n} records added. ${r.accounts.added.length} accounts added, ${r.accounts.merged.length} matched to accounts here.`),
            r.needEmail.length ? h('p', null, h('b', null, 'Needs an email: '), r.needEmail.join(', '), '. Add their work email in Manage hosts so they can sign in with Microsoft.') : null,
            h('p', { class: 'muted small' }, 'Check a few quizzes and results. When all is well, open the old site and send its links here (Move to the new site → Send everyone to the new site).')));
        }
        mount(app,
          pageHead({ current: 'movein', title: 'Bring in old data', sub: 'From the old Quiz Live site (Cloudflare)' }),
          card(h('h2', { class: 'card-title' }, '1. Get the file from the old site'),
            h('p', { class: 'muted', style: 'margin:0' }, 'On the old site, sign in as the admin and open Menu → Move to the new site → Download all data. It saves one file (quiz-live-export-….ndjson).'),
            h('h2', { class: 'card-title' }, '2. Choose that file here'), file, status,
            h('p', { class: 'muted small', style: 'margin:0' }, 'You see what will happen before anything is changed.')),
          box);
      }

      // ---------------------------------------------------------------- old site: download, and send links to the new site
      async function moveOut() {
        let st = { on: false, url: '' };
        try { st = await (await authed('/api/admin/moved')).json(); } catch { /* shown as off */ }
        const url = h('input', { type: 'url', value: st.url || 'https://quiz-live-ddc7cwfzdxhdadag.indiasouthcentral-01.azurewebsites.net', 'aria-label': 'Address of the new site', style: 'max-width:640px' });
        const msg = h('p', { class: 'muted small', role: 'status', style: 'margin:0' });
        const dl = h('button', { class: 'primary', onclick: async () => {
          dl.disabled = true; msg.textContent = 'Preparing the file… (large sites take a minute)';
          try {
            const r = await authed('/api/admin/export');
            if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Error ${r.status}`);
            const blob = await r.blob();
            const a = h('a', { href: URL.createObjectURL(blob), download: `quiz-live-export-${new Date().toISOString().slice(0, 10)}.ndjson` });
            document.body.append(a); a.click(); a.remove();
            msg.textContent = `Saved (${(blob.size / 1048576).toFixed(1)} MB). Upload it on the new site: Menu → Bring in old data.`;
          } catch (e) { msg.textContent = e.message; }
          dl.disabled = false;
        } }, '⬇ Download all data');
        const set = async (on) => {
          try {
            const r = await authed('/api/admin/moved', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on, url: url.value.trim() }) });
            const d = await r.json(); if (!r.ok) throw new Error(d.error);
            toast(on ? 'Old links now go to the new site' : 'The old site works again'); moveOut();
          } catch (e) { toast(e.message); }
        };
        mount(app,
          pageHead({ current: 'moveout', title: 'Move to the new site', sub: 'Quiz Live is moving to Azure' }),
          card(h('h2', { class: 'card-title' }, '1. Download all data'),
            h('p', { class: 'muted', style: 'margin:0' }, 'Everything stored here: quizzes, results, tests and banks, self assessment tries, Crossroads, dashboards, groups, pictures, music, accounts, host requests and courses. Sign-ins are not included. Games still running are not saved data: finish them first.'),
            h('div', { class: 'row', style: 'gap:8px' }, dl), msg),
          card(h('h2', { class: 'card-title' }, '2. Send everyone to the new site'),
            h('p', { class: 'muted', style: 'margin:0' }, 'Every page and link of this site (home, host page, join links, tests, Crossroads, courses) then opens the same page on the new site. Do this after the data is brought in there and checked, and when no quiz is running here.'),
            h('label', null, 'Address of the new site', url),
            st.on ? h('p', { class: 'ok' }, `✓ On: links go to ${st.url}`) : h('p', { class: 'muted' }, 'Off: this site works as before.'),
            h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
              st.on ? h('button', { onclick: () => set(false) }, 'Turn it off (this site works again)')
                : h('button', { class: 'primary', onclick: (e) => { const b = e.currentTarget; if (b.dataset.sure) return set(true); b.dataset.sure = '1'; b.textContent = 'Click again to send everyone to the new site'; } }, 'Send everyone to the new site')),
            h('p', { class: 'muted small', style: 'margin:0' }, 'While it is on, this admin page still opens at /host?stay=1 (to download again or turn it off).')));
      }

      return { bringIn, moveOut };
    },
  };
})();
