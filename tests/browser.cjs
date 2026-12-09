const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'http://xinjing.test';
const GLOBAL = 'xinjing:global:history';
const LOCAL = 'xinjing:thist:demo-rhythm';
const RHYTHM = '/test/demo-rhythm';
let browser;
before(async () => {
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => browser?.close());

async function open(t, route, setup) {
  const page = await browser.newPage();
  t.after(() => page.close());
  page.setDefaultTimeout(4000);
  await page.route(SITE + '/**', async req => {
    const url = new URL(req.request().url());
    if (url.pathname.startsWith('/_')) return req.fulfill({ status: 404 });
    const file = url.pathname === '/admin.html' ? 'admin/admin.html'
      : path.join('frontend', url.pathname === '/' ? 'index.html' : url.pathname);
    await req.fulfill({ path: path.join(ROOT, file) });
  });
  if (setup) await setup(page);
  await page.goto(SITE + route);
  return page;
}

async function submit(page) {
  await page.locator('.mbti-lrow').first().waitFor();
  await page.locator('.mbti-lrow').evaluateAll(rows => {
    for (const row of rows) row.querySelector('[data-val]').click();
  });
  await page.getByRole('button', { name: '查看结果', exact: true }).click();
  await page.getByRole('button', { name: '重新测试' }).waitFor();
}

async function navigate(page, hash) {
  await page.evaluate(value => { location.hash = value; }, hash);
}

test('首页可以继续旧草稿，首次打开时不请求计分器和图表', async t => {
  const requests = [];
  const page = await open(t, '/', async p => {
    p.on('request', req => requests.push(new URL(req.url()).pathname));
    await p.addInitScript(() => {
      localStorage.setItem('xinjing:draft:demo-rhythm:8', JSON.stringify({ answers: { 1: 2 } }));
    });
  });
  assert.match(await page.locator('.xj-draft-strip').textContent(), /1 \/ 8/);
  assert.deepEqual(requests.filter(p => ['/engine.js', '/charts.js'].includes(p)), []);
});

test('名片全部清空会删除两份结果，重开后无法查看', async t => {
  const page = await open(t, '/#' + RHYTHM + '?tier=8');
  await submit(page);
  assert.equal(await page.evaluate(k => JSON.parse(localStorage[k])[0].count, LOCAL), 8);
  await navigate(page, '/history');
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: '全部清空' }).click();
  for (const key of [GLOBAL, LOCAL]) {
    assert.deepEqual(await page.evaluate(k => JSON.parse(localStorage[k] || '[]'), key), []);
  }
  await navigate(page, RHYTHM);
  await page.getByRole('button', { name: /开始测 8/ }).waitFor();
  assert.equal(await page.locator('.mbti-hist-open').count(), 0);
});

test('封面清空和名片单条删除会同步结果', async t => {
  const page = await open(t, '/#' + RHYTHM + '?tier=8');
  await submit(page);
  await page.getByRole('button', { name: '重新测试' }).click();
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: '清空', exact: true }).click();
  assert.deepEqual(await page.evaluate(k => JSON.parse(localStorage[k] || '[]'), GLOBAL), []);
  await navigate(page, '/history');
  await page.locator('.xj-page-head').waitFor();
  await navigate(page, RHYTHM + '?tier=8');
  await submit(page);
  await navigate(page, '/history');
  await page.locator('.xj-hist-del').click();
  assert.deepEqual(await page.evaluate(k => JSON.parse(localStorage[k] || '[]'), LOCAL), []);
});

for (const [id, count, modifyBank] of [['demo-rhythm', 8, true], ['demo-calm', 4, false]]) {
  test(id + ' 阅后即焚从作答到结果均不保存草稿和历史', async t => {
    const page = await open(t, '/#/test/' + id + '?tier=' + count, async p => {
      if (!modifyBank) return;
      const source = await readFile(path.join(ROOT, 'frontend/data/demo-rhythm.js'), 'utf8');
      await p.route('**/data/demo-rhythm.js*', req => req.fulfill({
        contentType: 'text/javascript',
        body: source + "\nwindow.XinjingBanks['demo-rhythm'].ephemeral = true;",
      }));
    });
    await page.locator('.mbti-lrow [data-val]').first().click();
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.includes(':draft:'))), false);
    await submit(page);
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => /history|thist/.test(k))), []);
  });
}

async function admin(t) {
  const writes = [];
  const reads = [];
  const page = await open(t, '/admin.html', async p => {
    await p.route('**/_game_admin/api/**', async req => {
      const url = new URL(req.request().url());
      if (req.request().method() === 'POST') writes.push(req.request().postDataJSON());
      if (!url.pathname.endsWith('/reviews')) return req.fulfill({ json: {} });
      const offset = Number(url.searchParams.get('offset'));
      reads.push(url.searchParams);
      const total = url.searchParams.has('q') ? 1 : 51;
      const items = Array.from({ length: Math.max(0, Math.min(50, total - offset)) }, (_, i) => ({
        id: total - offset - i, status: 'pending', testName: '示例', comment: '记录 ' + (total - offset - i),
      }));
      return req.fulfill({ json: { items, total } });
    });
  });
  await page.locator('#connectBtn').click();
  await page.locator('#list article').first().waitFor();
  return { page, writes, reads };
}

test('回复留空取消，明确填写才通过', async t => {
  const { page, writes } = await admin(t);
  const reply = page.getByRole('button', { name: '回复并通过' }).first();
  for (const text of ['', '   ', '谢谢']) {
    page.once('dialog', d => d.accept(text));
    await reply.click();
  }
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => r.name.endsWith('/reply')));
  assert.deepEqual(writes, [{ id: 51, reply: '谢谢', approve: true }]);
});

test('审核列表可翻到第 51 条，搜索后回到第一页', async t => {
  const { page, reads } = await admin(t);
  await page.getByRole('button', { name: '下一页' }).click();
  await page.getByText('记录 1', { exact: true }).waitFor();
  assert.equal(await page.locator('#list article').count(), 1);
  await page.locator('#q').fill('搜索');
  await page.waitForResponse(r => new URL(r.url()).searchParams.get('q') === '搜索');
  assert.equal(reads.at(-1).get('offset'), '0');
});

test('名片无记录时仍可清理旧版本留下的单卷副本，保留草稿与偏好', async t => {
  const page = await open(t, '/#/history', p => p.addInitScript(() => {
    for (const key of ['xinjing:thist:removed-bank', 'xinjing:mbti:sjt:history', 'xinjing:mbti:history']) {
      localStorage.setItem(key, '[{"id":1}]');
    }
    localStorage.setItem('xinjing:draft:demo-rhythm:8', '{"answers":{"1":2}}');
    localStorage.setItem('xinjing:pref', '{"mode":"page"}');
  }));
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: '全部清空' }).click();
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).sort()), [
    'xinjing:draft:demo-rhythm:8', 'xinjing:pref',
  ]);
});

test('审核列表切换筛选后丢弃迟到的旧页', async t => {
  const { page } = await admin(t);
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  const oldPage = '**/_game_admin/api/reviews?*offset=50*';
  await page.route(oldPage, async req => {
    await delayed;
    await req.fulfill({ json: { total: 51, items: [{ id: 1, status: 'pending', comment: '旧页' }] } });
  });
  const request = page.waitForRequest(oldPage);
  await page.getByRole('button', { name: '下一页' }).click();
  await request;
  await page.route('**/_game_admin/api/reviews?status=hidden*', req =>
    req.fulfill({ json: { total: 1, items: [{ id: 9, status: 'hidden', comment: '新页' }] } }));
  await page.locator('[data-st="hidden"]').click();
  await page.getByText('新页', { exact: true }).waitFor();
  const finished = page.waitForEvent('requestfinished', req => req.url().includes('offset=50'));
  release();
  await finished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.deepEqual(await page.locator('#list .comment').allTextContents(), ['新页']);
});

test('从名片直达入口按需加载图表并导出 PNG', async t => {
  const requests = [];
  const page = await open(t, '/#/history', async p => {
    p.on('request', req => requests.push(new URL(req.url()).pathname));
    await p.addInitScript(() => {
      localStorage.setItem('xinjing:global:history', JSON.stringify([{
        testId: 'demo-tea', testName: '茶风味', recId: 1, at: '2026-01-01', code: '清茶', count: 8,
      }]));
    });
  });
  const button = page.getByRole('button', { name: '保存名片图片' });
  await button.waitFor();
  assert.ok(!requests.includes('/charts.js'));
  const downloading = page.waitForEvent('download');
  await button.click();
  const file = await (await downloading).path();
  assert.deepEqual((await readFile(file)).subarray(0, 8), Buffer.from('89504e470d0a1a0a', 'hex'));
  assert.ok(!requests.includes('/engine.js'));
});

test('删除缺少 recId 的旧名片只影响该条记录', async t => {
  const page = await open(t, '/#/history', p => p.addInitScript(() => {
    const testId = 'demo-rhythm';
    const old = { testId, at: '2025-01-01', snapshot: { id: 1 } };
    const other = { testId, at: '2025-02-01', recId: 2 };
    localStorage.setItem('xinjing:global:history', JSON.stringify([old, other]));
    localStorage.setItem('xinjing:thist:demo-rhythm', '[{"id":1},{"id":2}]');
  }));
  await page.locator('.xj-hist-del').first().click();
  assert.deepEqual(await page.evaluate(k => JSON.parse(localStorage[k] || '[]').map(x => x.id), LOCAL), [2]);
  assert.deepEqual(await page.evaluate(k => JSON.parse(localStorage[k] || '[]').map(x => x.recId), GLOBAL), [2]);
});

test('搜索防抖与等待响应期间立即撤下旧记录的审核按钮', async t => {
  const { page } = await admin(t);
  await page.locator('#q').fill('新条件');
  assert.equal(await page.locator('#list button').count(), 0);
});

test('可选 MBTI 引擎遵守目录的阅后即焚设置', async t => {
  const page = await open(t, '/#/test/mbti?tier=60', async p => {
    const catalog = await readFile(path.join(ROOT, 'frontend/catalog.js'), 'utf8');
    await p.route('**/catalog.js*', req => req.fulfill({ contentType: 'text/javascript', body: catalog +
      "\nconst cat = window.XinjingCatalog; cat.byId.mbti = {...cat.byId['demo-rhythm'], id:'mbti', mode:'mbti', ephemeralDefault:true};" }));
    await p.route('**/mbti-data.js*', req => req.fulfill({ contentType: 'text/javascript', body: `
      const axes = ['EI', 'SN', 'TF', 'JP'];
      window.MBTI_BANK_DATA = {
        AXES: Object.fromEntries(axes.map(axis => [axis, { left: axis[0], right: axis[1], facets: [['甲', '乙']] }])),
        selectQuestions: count => Array.from({length:count}, (_, i) => ({id:i+1, axis:axes[i%4], facet:0, k:1, text:'样题'})),
        PROFILES: { ESTJ: { name:'示例', stack:[], strengths:[], blindspots:[], matches:[] } },
      };
    ` }));
    await p.addInitScript(() => localStorage.setItem('xinjing:mbti:pref', '{"autoNext":false}'));
  });
  for (let i = 0; i < 6; i++) {
    await page.locator('.mbti-lrow').first().waitFor();
    await page.locator('.mbti-lrow').evaluateAll(rows => rows.forEach(row => row.querySelector('[data-val]').click()));
    if (i < 5) await page.getByRole('button', { name: '下一页 →' }).click();
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('xinjing:mbti:draft:60')), null);
  await page.getByRole('button', { name: '查看结果', exact: true }).click();
  await page.locator('.mbti-result').waitFor();
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => /history/.test(k))), []);
});
