/* 心镜 · 体验反馈、体感评价与赞赏配置模块
 * 安全约定：
 * 1. 所有来自服务端或用户的文本 100% 通过 textContent 写入，零 innerHTML 拼接。
 * 2. 情绪自评卷（wellbeing）前端同样不渲染星级、公开评论列表与结果码选项（服务端亦有强制拦截）。
 * 3. 公开均分仅在服务端返回 showAvg=true（已审满 30 条）时展示，绝不在入口封面页显示。
 * 4. Cloudflare Turnstile 脚本仅在服务端配置就绪（turnstileEnabled=true）时按需动态加载。 */
(() => {
  'use strict';

  // 内置默认私密测试（离线兜底）；运行时会与服务端 /_api/config 返回的 privateOnlyTests 合并
  const DEFAULT_PRIVATE = new Set(['demo-calm']);
  const DEFAULT_TAGS_PUBLIC = [
    '说中了', '细节贴切', '题干好懂', '图表直观', '愿意分享',
    '结果偏泛', '题意含糊', '选项不够', '题量偏长', '有些偏颇',
  ];
  const DEFAULT_TAGS_WELLBEING = [
    '题干清晰', '表述温和', '题意含糊', '选项不够', '排版建议',
  ];
  const STAR_WORDS = ['', '很偏', '有点偏', '一般', '挺准', '很贴合'];
  const PENDING_PREFIX = 'xinjing:pending_fb:';
  const PENDING_TTL_MS = 7 * 24 * 3600 * 1000;

  let cfgPromise = null;
  let turnstilePromise = null;

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  };

  function fallbackConfig() {
    return {
      turnstileEnabled: false,
      turnstileSiteKey: '',
      feedbackOpen: false,
      devBypass: false,
      offline: true,
      donate: { enabled: false, wechatUrl: '', alipayUrl: '', note: '' },
      privateOnlyTests: [...DEFAULT_PRIVATE],
      minPublicRatingCount: 30,
      tagsPublic: DEFAULT_TAGS_PUBLIC,
      tagsWellbeing: DEFAULT_TAGS_WELLBEING,
    };
  }

  function getConfig() {
    if (cfgPromise) return cfgPromise;
    cfgPromise = fetch('/_api/config', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
      .then((res) => {
        if (!res.ok) { cfgPromise = null; return fallbackConfig(); }
        return res.json();
      })
      .then((data) => (data && typeof data === 'object' ? data : fallbackConfig()))
      .catch(() => { cfgPromise = null; return fallbackConfig(); });
    return cfgPromise;
  }

  function loadTurnstileScript() {
    if (window.turnstile && typeof window.turnstile.render === 'function') {
      return Promise.resolve(window.turnstile);
    }
    if (turnstilePromise) return turnstilePromise;
    turnstilePromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.defer = true;
      s.onload = () => {
        if (window.turnstile && typeof window.turnstile.render === 'function') {
          resolve(window.turnstile);
        } else {
          turnstilePromise = null;
          reject(new Error('Turnstile 未就绪'));
        }
      };
      s.onerror = () => {
        turnstilePromise = null;
        reject(new Error('人机验证脚本加载失败'));
      };
      document.head.appendChild(s);
    });
    return turnstilePromise;
  }

  function readPending(testId) {
    try {
      const raw = localStorage.getItem(PENDING_PREFIX + testId);
      const list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) return [];
      const now = Date.now();
      return list.filter((x) => x && typeof x === 'object' && (now - Number(x.savedAt || 0)) < PENDING_TTL_MS);
    } catch {
      return [];
    }
  }

  function writePending(testId, list) {
    try {
      if (!list.length) localStorage.removeItem(PENDING_PREFIX + testId);
      else localStorage.setItem(PENDING_PREFIX + testId, JSON.stringify(list.slice(0, 5)));
    } catch { /* ignore */ }
  }

  /** 后端返回 UTC ISO 时间（…Z），按访客本地时区显示日期，避免东八区凌晨的留言显示成前一天 */
  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function renderReviewCard(item, { isLocalPending = false, onDismiss = null } = {}) {
    const card = el('article', `xj-fb-card${isLocalPending ? ' is-pending' : ''}`);
    const top = el('div', 'xj-fb-card-top');
    top.append(el('span', 'xj-fb-nick', item.nickname || '匿名访客'));
    if (item.tierCount > 0) top.append(el('span', 'xj-fb-meta', `${item.tierCount}题版`));
    if (item.resultCode && !item.isPrivate) top.append(el('span', 'xj-fb-code', item.resultCode));
    if (item.rating != null && !item.isPrivate) {
      const r = Math.max(1, Math.min(5, Number(item.rating)));
      const st = el('span', 'xj-fb-stars', `${'★'.repeat(r)}${'☆'.repeat(5 - r)}`);
      st.setAttribute('aria-label', `贴合感 ${r} 星`);
      top.append(st);
    }
    if (isLocalPending) {
      top.append(
        el(
          'span',
          'xj-fb-pbadge',
          item.isPrivate ? '私密已送达 · 仅作者可见' : '待审中 · 仅你本机可见（通常 1–3 天）'
        )
      );
    } else if (item.createdAt) {
      top.append(el('span', 'xj-fb-date', fmtDate(item.createdAt)));
    }
    if (isLocalPending && typeof onDismiss === 'function') {
      const x = el('button', 'xj-fb-dismiss', '移除');
      x.type = 'button';
      x.addEventListener('click', onDismiss);
      top.append(x);
    }
    card.append(top);

    const hasTags = Array.isArray(item.tags) && item.tags.length > 0;
    const hasFlags = isLocalPending && Array.isArray(item.flaggedQs) && item.flaggedQs.length > 0;
    if (hasTags || hasFlags) {
      const row = el('div', 'xj-fb-ctags');
      if (hasTags) item.tags.forEach((t) => row.append(el('span', 'xj-fb-ctag', t)));
      if (hasFlags) item.flaggedQs.forEach((n) => row.append(el('span', 'xj-fb-cflag', `已附第 ${n} 题`)));
      card.append(row);
    }
    if (item.comment) {
      card.append(el('p', 'xj-fb-text', item.comment));
    } else {
      card.append(el('p', 'xj-fb-text is-quiet', '（未留文字留言）'));
    }
    if (item.authorReply) {
      const rep = el('div', 'xj-fb-reply');
      rep.append(el('span', 'xj-fb-reply-k', '作者回复：'), el('span', null, item.authorReply));
      if (item.replyAt) rep.append(el('span', 'xj-fb-reply-d', ` · ${fmtDate(item.replyAt)}`));
      card.append(rep);
    }
    return card;
  }

  /** 文末「随喜奉茶」软卡：隐私 / 情绪类测试与目录标记 noDonate 的测试一律不渲染；未配置赞赏码时隐藏 */
  function createDonateStrip(testMeta, cfg, isWellbeing) {
    if (!testMeta || isWellbeing || testMeta.noDonate || testMeta.wellbeing || testMeta.cat === 'wellbeing') return null;
    if (!cfg || !cfg.donate || cfg.donate.enabled !== true) return null;
    const card = el('aside', 'xj-donate-card');
    card.setAttribute('aria-label', '随喜奉茶');
    const cup = el('span', 'xj-donate-cup', '茶');
    cup.setAttribute('aria-hidden', 'true');
    const copy = el('div', 'xj-donate-copy');
    copy.append(
      el('strong', 'xj-donate-title', '随喜奉茶'),
      el('p', 'xj-donate-text', '心镜全部测试永久免费。若这面镜子曾带给你一点启发，可以请作者喝杯茶，仅用于域名与服务器维护。')
    );
    const a = el('a', 'xj-donate-link', '去奉茶 →');
    a.href = '#/support';
    card.append(cup, copy, a);
    return card;
  }

  function mount(host, { testMeta, result, flaggedQs = [], toast = null } = {}) {
    if (!host || !testMeta || !result) return { destroy() {} };
    let destroyed = false;
    let tsWidgetId = null;

    const notify = (m) => { if (typeof toast === 'function') toast(m); };
    const sec = el('section', 'mbti-section xj-fb');
    const head = el('div', 'xj-fb-head');
    const isWellbeingInit = Boolean(testMeta.wellbeing || DEFAULT_PRIVATE.has(testMeta.id));
    const titleEl = el('h3', 'card-title', isWellbeingInit ? '量表体验反馈（私密 · 仅作者可见）' : '体验反馈与体感评价');
    head.append(titleEl);
    const statBadge = el('span', 'xj-fb-stat');
    head.append(statBadge);
    sec.append(head);

    const body = el('div', 'xj-fb-body');
    body.append(el('p', 'xj-fb-loading', '正在读取反馈区…'));
    sec.append(body);
    host.append(sec);

    const donateSlot = el('div', 'xj-donate-slot');
    host.append(donateSlot);

    const qMax = Number(testMeta.qMax || result.count || 200);
    const initFlags = [...new Set(
      (Array.isArray(flaggedQs) && flaggedQs.length ? flaggedQs : (result.flaggedQs || []))
        .map((x) => Number(x))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= qMax)
    )].sort((a, b) => a - b).slice(0, 10);

    getConfig().then(async (cfg) => {
      if (destroyed || !sec.isConnected) return;
      const privSet = new Set([
        ...DEFAULT_PRIVATE,
        ...(Array.isArray(cfg.privateOnlyTests) ? cfg.privateOnlyTests : []),
      ]);
      const isWellbeing = Boolean(testMeta.wellbeing || privSet.has(testMeta.id));
      titleEl.textContent = isWellbeing ? '量表体验反馈（私密 · 仅作者可见）' : '体验反馈与体感评价';
      const dStrip = createDonateStrip(testMeta, cfg, isWellbeing);
      if (dStrip) donateSlot.append(dStrip);

      body.textContent = '';

      // 情绪卷安全提示（绝不展示评分与公开评论，热线可直拨）
      if (isWellbeing) {
        const safe = el('aside', 'xj-fb-safe');
        safe.append(el('strong', null, '如果你此刻很难受，这里不是求助渠道'));
        const p = el('p');
        const mkTel = (num) => {
          const a = el('a', 'xj-tel-link', num);
          a.href = `tel:${num}`;
          return a;
        };
        p.append(
          '请先联系身边信任的亲友，或拨打全国统一心理援助热线 ',
          mkTel('12356'),
          '、希望 24 热线 ',
          mkTel('400-161-9995'),
          '；如有立即安全危险，请直接拨打 ',
          mkTel('120'),
          ' / ',
          mkTel('110'),
          '。下方表单仅用于改进题干措辞与排版，作者可能数日后才查看；你的得分不会被采集，留言也不会公开或留存在本机。'
        );
        safe.append(p);
        body.append(safe);
      }

      // 表单区
      const needTurnstile = Boolean(cfg.turnstileEnabled && cfg.turnstileSiteKey);
      const formWrap = el('div', 'xj-fb-form-wrap');
      if (!cfg.feedbackOpen) {
        const closed = el('p', 'xj-fb-closed', cfg.offline
          ? '反馈服务暂时连不上，全部量表仍可在本地正常使用。'
          : '评价提交暂未开放，全部量表均可在本地正常使用。');
        formWrap.append(closed);
      } else {
        const form = el('form', 'xj-fb-form');
        form.noValidate = true;

        let pickedRating = 0;
        const pickedTags = new Set();
        // 情绪卷默认不预填作答标记（例如 PHQ-9 第 9 题较为敏感），仅提交用户主动添加的题号
        const pickedFlags = new Set(isWellbeing ? [] : initFlags);
        let tsToken = '';
        let tsMounted = false;

        // 公开卷：1–5 星「贴合感」
        let starHint = null;
        const starBtns = [];
        if (!isWellbeing) {
          const sRow = el('div', 'xj-fb-row');
          sRow.append(el('span', 'xj-fb-lbl', '本次贴合感'));
          const stars = el('div', 'xj-fb-star-pick');
          stars.setAttribute('role', 'radiogroup');
          stars.setAttribute('aria-label', '贴合感评分 1 到 5 星');
          const syncStars = (hoverVal = 0) => {
            const active = hoverVal || pickedRating;
            starBtns.forEach((b, idx) => {
              const v = idx + 1;
              b.classList.toggle('is-lit', v <= active);
              b.setAttribute('aria-checked', String(v === pickedRating));
            });
            if (starHint) {
              starHint.textContent = active ? `${active} 星 · ${STAR_WORDS[active]}` : '轻点选择（1–5 星）';
            }
          };
          for (let v = 1; v <= 5; v++) {
            const b = el('button', 'xj-star-btn', '★');
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', 'false');
            b.setAttribute('aria-label', `${v} 星：${STAR_WORDS[v]}`);
            b.addEventListener('mouseenter', () => syncStars(v));
            b.addEventListener('mouseleave', () => syncStars(0));
            b.addEventListener('click', () => { pickedRating = v; syncStars(0); });
            starBtns.push(b);
            stars.append(b);
          }
          starHint = el('span', 'xj-fb-star-hint', '轻点选择（1–5 星）');
          sRow.append(stars, starHint);
          form.append(sRow);
        }

        // 结构化标签（最多 4 个）
        const tagPool = isWellbeing
          ? (cfg.tagsWellbeing || DEFAULT_TAGS_WELLBEING)
          : (cfg.tagsPublic || DEFAULT_TAGS_PUBLIC);
        const tRow = el('div', 'xj-fb-row is-col');
        tRow.append(el('span', 'xj-fb-lbl', '体感标签（可选，最多 4 个）'));
        const tBox = el('div', 'xj-fb-tags');
        tagPool.forEach((tg) => {
          const b = el('button', 'xj-tag-btn', tg);
          b.type = 'button';
          b.setAttribute('aria-pressed', 'false');
          b.addEventListener('click', () => {
            if (pickedTags.has(tg)) {
              pickedTags.delete(tg);
              b.classList.remove('is-on');
              b.setAttribute('aria-pressed', 'false');
            } else {
              if (pickedTags.size >= 4) {
                notify('最多选择 4 个标签');
                return;
              }
              pickedTags.add(tg);
              b.classList.add('is-on');
              b.setAttribute('aria-pressed', 'true');
            }
          });
          tBox.append(b);
        });
        tRow.append(tBox);
        form.append(tRow);

        // 纠结 / 难答题号
        const fRow = el('div', 'xj-fb-row is-col');
        fRow.append(el('span', 'xj-fb-lbl', '觉得含糊或难答的题号（可选，帮助打磨题目）'));
        const fBox = el('div', 'xj-fb-flags');
        const renderFlagChips = () => {
          fBox.textContent = '';
          [...pickedFlags].sort((a, b) => a - b).forEach((n) => {
            const chip = el('button', 'xj-flag-chip', `第 ${n} 题 ×`);
            chip.type = 'button';
            chip.title = '点击移除该题号';
            chip.addEventListener('click', () => { pickedFlags.delete(n); renderFlagChips(); });
            fBox.append(chip);
          });
          if (pickedFlags.size < 10) {
            const addWrap = el('span', 'xj-flag-add');
            const inp = el('input', 'xj-flag-inp');
            inp.type = 'number';
            inp.min = '1';
            inp.max = String(qMax);
            inp.placeholder = `题号 1–${qMax}`;
            inp.setAttribute('aria-label', '添加难答题号');
            const addBtn = el('button', 'xj-flag-addbtn', '＋添');
            addBtn.type = 'button';
            const doAdd = () => {
              const v = Number(inp.value.trim());
              if (Number.isInteger(v) && v >= 1 && v <= qMax) {
                pickedFlags.add(v);
                renderFlagChips();
              } else {
                notify(`请输入 1 到 ${qMax} 之间的题号`);
              }
            };
            addBtn.addEventListener('click', doAdd);
            inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });
            addWrap.append(inp, addBtn);
            fBox.append(addWrap);
          }
        };
        renderFlagChips();
        fRow.append(fBox);
        form.append(fRow);

        // 文字留言
        const cRow = el('div', 'xj-fb-row is-col');
        const cHead = el('div', 'xj-fb-lbl-row');
        cHead.append(el('span', 'xj-fb-lbl', isWellbeing ? '改进建议' : '写一句体感留言（可选，先审后显）'));
        const cntEl = el('span', 'xj-fb-cnt', '0 / 300');
        cHead.append(cntEl);
        const ta = el('textarea', 'xj-fb-textarea');
        ta.rows = 3;
        ta.maxLength = 300;
        ta.placeholder = isWellbeing
          ? '哪道题的表述让你困惑，或哪里可以更温和清晰？'
          : '哪句说中了，哪句说偏了？（请勿留网址或联系方式）';
        ta.addEventListener('input', () => { cntEl.textContent = `${ta.value.length} / 300`; });
        cRow.append(cHead, ta);
        form.append(cRow);

        // 昵称与隐私选项
        const optRow = el('div', 'xj-fb-opts');
        const nickInp = el('input', 'xj-fb-nick-inp');
        nickInp.type = 'text';
        nickInp.maxLength = 16;
        nickInp.placeholder = '昵称（可选，默认匿名）';
        nickInp.setAttribute('aria-label', '昵称');
        optRow.append(nickInp);

        let attachCodeCb = null;
        let privateCb = null;
        if (!isWellbeing) {
          if (result.code) {
            const lbl1 = el('label', 'xj-fb-check');
            attachCodeCb = document.createElement('input');
            attachCodeCb.type = 'checkbox';
            attachCodeCb.checked = false;
            lbl1.append(attachCodeCb, ` 附带结果「${String(result.code).slice(0, 16)}」`);
            optRow.append(lbl1);
          }
          const lbl2 = el('label', 'xj-fb-check');
          privateCb = document.createElement('input');
          privateCb.type = 'checkbox';
          privateCb.checked = false;
          lbl2.append(privateCb, ' 仅作者可见（不公开）');
          optRow.append(lbl2);
        }
        form.append(optRow);

        // 蜜罐字段（人类不可见）
        const hp = document.createElement('input');
        hp.type = 'text';
        hp.name = 'website';
        hp.className = 'xj-hp';
        hp.tabIndex = -1;
        hp.autocomplete = 'off';
        hp.setAttribute('aria-hidden', 'true');
        form.append(hp);

        // Turnstile 挂载位（首次聚焦/交互表单时再懒加载，减少情绪卷与未交互访问的第三方请求）
        const tsWrap = el('div', 'xj-fb-ts');
        const ensureTurnstile = () => {
          if (!needTurnstile || tsMounted || destroyed || !tsWrap.isConnected) return;
          tsMounted = true;
          tsWrap.textContent = '';
          tsWrap.append(el('span', 'xj-fb-ts-note', '加载人机验证中…'));
          loadTurnstileScript()
            .then((ts) => {
              if (destroyed || !tsWrap.isConnected) return;
              tsWrap.textContent = '';
              tsWidgetId = ts.render(tsWrap, {
                sitekey: cfg.turnstileSiteKey,
                action: 'submit_review',
                theme: 'light',
                size: 'flexible',
                callback: (tok) => { tsToken = tok || ''; },
                'expired-callback': () => { tsToken = ''; },
                'error-callback': () => { tsToken = ''; },
              });
            })
            .catch(() => {
              tsMounted = false;
              if (tsWrap.isConnected) {
                tsWrap.textContent = '';
                tsWrap.append(el('span', 'xj-fb-err', '人机验证加载失败，请检查网络后重试。'));
              }
            });
        };
        const resetTurnstile = () => {
          tsToken = '';
          if (needTurnstile && window.turnstile && tsWidgetId != null) {
            try { window.turnstile.reset(tsWidgetId); } catch { /* ignore */ }
          }
        };
        if (needTurnstile) {
          tsWrap.append(el('span', 'xj-fb-ts-note', '填写反馈时将自动加载人机验证'));
          form.append(tsWrap);
          form.addEventListener('focusin', ensureTurnstile, { once: true });
          form.addEventListener('pointerdown', ensureTurnstile, { once: true });
        }

        const foot = el('div', 'xj-fb-foot');
        const msgEl = el('span', 'xj-fb-msg');
        msgEl.setAttribute('role', 'status');
        const subBtn = el('button', 'btn btn-primary btn-sm', isWellbeing ? '提交私密反馈' : '提交反馈');
        subBtn.type = 'submit';
        foot.append(subBtn, msgEl);
        form.append(foot);

        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          msgEl.className = 'xj-fb-msg';
          msgEl.textContent = '';

          if (!isWellbeing && !pickedRating) {
            msgEl.className = 'xj-fb-msg is-err';
            msgEl.textContent = '请先点选 1–5 星贴合感评分';
            return;
          }
          const comment = ta.value.trim();
          if (isWellbeing && !comment && !pickedTags.size && !pickedFlags.size) {
            msgEl.className = 'xj-fb-msg is-err';
            msgEl.textContent = '请至少选择一个标签、题号或写一句建议';
            return;
          }
          if (comment && comment.length < 2) {
            msgEl.className = 'xj-fb-msg is-err';
            msgEl.textContent = '留言可留空，或写 2 个字以上';
            return;
          }
          if (needTurnstile && !tsToken) {
            ensureTurnstile();
            msgEl.className = 'xj-fb-msg is-err';
            msgEl.textContent = '请先完成上方人机验证';
            return;
          }

          const payload = {
            testId: testMeta.id,
            tierCount: Number(result.count || 0),
            rating: isWellbeing ? null : pickedRating,
            tags: [...pickedTags],
            flaggedQs: [...pickedFlags].sort((a, b) => a - b),
            comment,
            nickname: nickInp.value.trim(),
            resultCode: (!isWellbeing && attachCodeCb && attachCodeCb.checked) ? String(result.code || '').slice(0, 24) : '',
            isPrivate: isWellbeing || Boolean(privateCb && privateCb.checked),
            website: hp.value,
            turnstileToken: tsToken,
          };

          subBtn.disabled = true;
          subBtn.textContent = '提交中…';
          try {
            const res = await fetch('/_api/reviews', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify(payload),
            });
            let data = null;
            try { data = await res.json(); } catch { /* ignore */ }
            if (!res.ok) {
              msgEl.className = 'xj-fb-msg is-err';
              msgEl.textContent = (data && data.message) || `提交失败（HTTP ${res.status}）`;
              resetTurnstile();
              return;
            }
            // 仅公开量表写入本地待审回显；情绪自评卷绝不写 localStorage（避免公用设备留痕）
            if (!isWellbeing) {
              const echoItem = {
                id: data && data.id ? data.id : Date.now(),
                nickname: payload.nickname || '匿名访客',
                tierCount: payload.tierCount,
                rating: payload.rating,
                tags: payload.tags,
                flaggedQs: payload.flaggedQs,
                comment: payload.comment,
                resultCode: payload.resultCode,
                isPrivate: payload.isPrivate,
                savedAt: Date.now(),
              };
              const curP = readPending(testMeta.id);
              curP.unshift(echoItem);
              writePending(testMeta.id, curP);
              renderPendingList();
            }

            // 重置表单
            ta.value = '';
            cntEl.textContent = '0 / 300';
            pickedTags.clear();
            tBox.querySelectorAll('.xj-tag-btn').forEach((b) => {
              b.classList.remove('is-on');
              b.setAttribute('aria-pressed', 'false');
            });
            resetTurnstile();
            msgEl.className = 'xj-fb-msg is-ok';
            msgEl.textContent = isWellbeing
              ? '已送达，仅作者可见（未留存在本机存储）。'
              : ((data && data.message) || '已收到反馈，感谢分享。');
            notify('反馈已提交');
          } catch {
            resetTurnstile();
            msgEl.className = 'xj-fb-msg is-err';
            msgEl.textContent = '网络暂时不通，请稍后重试';
          } finally {
            subBtn.disabled = false;
            subBtn.textContent = isWellbeing ? '提交私密反馈' : '提交反馈';
          }
        });

        formWrap.append(form);
      }
      body.append(formWrap);

      // 本地待审回显区（情绪卷不读写 localStorage）
      const pendingHost = el('div', 'xj-fb-pending-host');
      body.append(pendingHost);
      let approvedIdSet = new Set();
      function renderPendingList() {
        pendingHost.textContent = '';
        if (isWellbeing) return;
        const list = readPending(testMeta.id).filter((x) => !approvedIdSet.has(x.id));
        writePending(testMeta.id, list);
        list.forEach((it) => {
          pendingHost.append(renderReviewCard(it, {
            isLocalPending: true,
            onDismiss: () => {
              const next = readPending(testMeta.id).filter((x) => x.id !== it.id);
              writePending(testMeta.id, next);
              renderPendingList();
            },
          }));
        });
      }
      renderPendingList();

      // 公开评论列表（情绪卷绝不请求、绝不展示）
      if (!isWellbeing && !cfg.offline) {
        const listHost = el('div', 'xj-fb-list');
        const moreWrap = el('div', 'xj-fb-more');
        body.append(listHost, moreWrap);

        let beforeId = 0;
        const minCnt = Number(cfg.minPublicRatingCount || 30);

        async function loadPage(append = false) {
          const qs = new URLSearchParams({ test_id: testMeta.id, limit: '12' });
          if (append && beforeId > 0) qs.set('before', String(beforeId));
          try {
            const res = await fetch(`/_api/reviews?${qs.toString()}`, {
              cache: 'no-store',
              headers: { Accept: 'application/json' },
            });
            if (!res.ok) return;
            const data = await res.json();
            if (destroyed || !sec.isConnected) return;
            if (data.privateOnly) return;

            if (!append) {
              listHost.textContent = '';
              if (data.showAvg && data.avg != null) {
                statBadge.textContent = `贴合感 ${Number(data.avg).toFixed(1)} ★ · ${data.ratingCount} 条评分（主观体感，不代表测评效度）`;
              } else if (data.total > 0) {
                statBadge.textContent = `${data.total} 条公开反馈（满 ${minCnt} 条评分显示均分）`;
              } else {
                statBadge.textContent = '先审后显 · 欢迎留下第一条体感';
              }
            }

            const items = Array.isArray(data.items) ? data.items : [];
            if (!append && !items.length) {
              listHost.append(el('p', 'xj-fb-empty', '还没有公开展示的评价，做第一位分享体感的人吧。'));
            } else {
              items.forEach((it) => {
                approvedIdSet.add(it.id);
                listHost.append(renderReviewCard(it));
                beforeId = it.id;
              });
              renderPendingList();
            }

            moreWrap.textContent = '';
            if (data.hasMore) {
              const mb = el('button', 'btn btn-ghost btn-sm', '加载更多评价');
              mb.type = 'button';
              mb.addEventListener('click', () => { mb.disabled = true; loadPage(true); });
              moreWrap.append(mb);
            }
          } catch { /* 静默 */ }
        }
        loadPage(false);
      }
    });

    return {
      destroy() {
        destroyed = true;
        if (tsWidgetId != null && window.turnstile && typeof window.turnstile.remove === 'function') {
          try { window.turnstile.remove(tsWidgetId); } catch { /* ignore */ }
          tsWidgetId = null;
        }
      },
    };
  }

  window.XinjingFeedback = {
    getConfig,
    mount,
  };
})();
