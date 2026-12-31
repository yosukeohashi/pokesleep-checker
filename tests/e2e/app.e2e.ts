// 主な使い方を、スマホとパソコンの画面幅で通しで確かめる
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const axeSrc = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const errorsOf = (page: Page) => { const list: string[] = []; page.on('pageerror', e => list.push(e.message)); return list; };

async function judge(page: Page, kana: string, subs: string[], nature: string) {
  await page.goto('#checker');
  await page.locator('#cardPoke input[type=search]').fill(kana);
  for (const s of subs) await page.locator('.sub-chips .subchip', { hasText: s }).first().click();
  await page.locator('.nature-grid button', { hasText: nature }).click();
  await page.locator('#checkBtn').click();
  await expect(page.locator('#result .rank-big')).toBeVisible({ timeout: 20_000 });
}

test('判定・保存・ホーム・さがす・共有リンク', async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto('./');
  await expect(page.locator('.home')).toBeVisible();
  await judge(page, 'えるふーん', ['食材確率アップM', 'おてつだいスピードM', 'おてつだいボーナス'], 'ひかえめ');
  await expect(page.locator('#result')).toContainText('総合');
  await expect(page.locator('#result .keep')).toContainText('はじめての1匹');
  await page.locator('.res-tabs [role=tab]', { hasText: '期待値' }).click();
  await page.locator('#result .explain summary').click();
  await expect(page.locator('#result .ex-list li')).toHaveCount(8);
  await page.getByRole('button', { name: '保存する' }).click();
  await page.goto('#home');
  await expect(page.locator('.kpi').first()).toContainText('1');
  await expect(page.locator('.today')).toBeVisible();
  await expect(page.locator('.badge-c')).toHaveCount(0);
  await page.getByRole('tab', { name: '記録' }).click();
  await expect(page.locator('.badge-c.got').first()).toBeVisible();
  await page.getByRole('tab', { name: 'まとめ' }).click();
  // さがす
  await page.keyboard.press('Control+K');
  await page.locator('.pal input').fill('えるふ');
  await expect(page.locator('.pal-list button').first()).toContainText('エルフーン');
  await page.keyboard.press('Escape');
  // 共有リンク
  const hash = await page.evaluate(() => { const r = JSON.parse(localStorage.getItem('pks2_records')!)[0]; const b = new TextEncoder().encode(JSON.stringify(r)); let s = ''; b.forEach(x => { s += String.fromCharCode(x); }); return '#share=' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); });
  await page.evaluate(h => { location.hash = h; }, hash);
  await expect(page.locator('.dash-bar')).toContainText('見せてもらった個体');
  expect(errors).toEqual([]);
});

test('全ページが開ける・削除して元に戻せる', async ({ page }) => {
  const errors = errorsOf(page);
  await judge(page, 'ばたふりー', ['スキル確率アップM'], 'さみしがり');
  await page.getByRole('button', { name: '保存する' }).click();
  for (const h of ['dex', 'team', 'cook', 'grow', 'box', 'field', 'dict', 'config', 'home']) {
    await page.goto('#' + h);
    await expect(page.locator('main.main')).not.toContainText('この画面で問題が起きました');
  }
  await page.goto('#checker');
  await page.locator('button.del').first().click();
  await page.locator('.del-ask .btn.danger').click();
  await page.locator('.toast button').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('pks2_records')!).length)).toBe(1);
  expect(errors).toEqual([]);
});

test('使いやすさの点検（axe：重大・深刻なし）', async ({ page }) => {
  await judge(page, 'えるふーん', ['食材確率アップM'], 'ひかえめ');
  await page.getByRole('button', { name: '保存する' }).click();
  const found: string[] = [];
  for (const h of ['home', 'checker', 'team', 'config', 'dex', 'box', 'cook', 'grow', 'field', 'dict', 'research', 'items']) {
    await page.goto('#' + h);
    await page.waitForTimeout(900);
    await page.addScriptTag({ content: axeSrc });
    const res = await page.evaluate(async () => {
      const r = await (window as unknown as { axe: { run: (o: object) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } }).axe.run({ resultTypes: ['violations'] });
      return r.violations.filter(v => v.impact === 'critical' || v.impact === 'serious').map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`);
    });
    found.push(...res.map(x => '#' + h + ' ' + x));
  }
  expect(found).toEqual([]);
});

test('チーム編成をスクショから入れる（AIの返事はテスト用の作り物）', async ({ page }) => {
  const errors = errorsOf(page);
  await judge(page, 'えるふーん', ['食材確率アップM'], 'ひかえめ');
  await page.getByRole('button', { name: '保存する' }).click();
  await page.evaluate(() => { const k = 'pks2_settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.ai = { provider: 'gemini', key: 'test-key', model: '' }; localStorage.setItem(k, JSON.stringify(s)); });
  let call = 0;
  await page.route('https://generativelanguage.googleapis.com/**', route => {
    call++;
    const body = call === 1
      ? { members: [
          { pokemon: 'エルフーン', dex: 547, level: 30, nickname: 'わたぼう', box_2d: [100, 50, 300, 250], confidence: 0.6, candidates: ['モンメン'] },
          { pokemon: 'バタフリー', dex: 12, level: 25, nickname: 'バタフリー', box_2d: [100, 300, 300, 500], confidence: 0.97, candidates: [] },
          { pokemon: null, level: 10, nickname: '？', box_2d: [100, 550, 300, 750], confidence: 0.1, candidates: [] }] }
      : { results: [{ pokemon: 'エルフーン', dex: 547, confidence: 0.92, candidates: ['モンメン'] }, { pokemon: null, confidence: 0.2, candidates: ['バタフリー'] }] };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }] }) });
  });
  await page.goto('#team'); await page.reload();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'team.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.st-row')).toHaveCount(3);
  await expect(page.locator('.st-row').nth(0)).toContainText('2回見て同じ答え');
  await expect(page.locator('.st-row').nth(2)).toContainText('種類がわかりません');
  await expect(page.locator('.st-crop')).toHaveCount(3);
  await page.getByRole('button', { name: '3匹目を外す' }).click();
  expect(call).toBe(2); // 2回目はまとめて1回
  await page.getByRole('button', { name: 'このチームにする' }).click();
  const team = await page.evaluate(() => JSON.parse(localStorage.getItem('pks2_team')!).members);
  expect(team[0].name).toBe('エルフーン'); expect(team[0].lv).toBe(30); expect(team[0].rec).not.toBe('');
  expect(team[1].name).toBe('バタフリー'); expect(team[1].rec).toBe('');
  expect(errors).toEqual([]);
});

test('保存した個体を修正して上書き・アイテムを使ったらの比較', async ({ page }) => {
  const errors = errorsOf(page);
  await judge(page, 'えるふーん', ['おてつだいスピードS', '食材確率アップS'], 'さみしがり');
  await page.getByRole('button', { name: '保存する' }).click();
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem('pks2_records')!)[0].id);
  // アイテムを使ったら
  await page.locator('button.open-btn').first().click();
  await expect(page.locator('.dash')).toBeVisible();
  const sim = page.locator('.card', { hasText: 'アイテムを使ったら' });
  await sim.locator('.seg button', { hasText: '使う（補正なし）' }).click();
  await sim.locator('select[aria-label="Lv10のサブスキル"]').selectOption('おてつだいスピードM');
  await expect(sim.locator('.sim-tbl')).toContainText('総合点', { timeout: 20_000 });
  await expect(sim.locator('.sim-tbl tr', { hasText: '総合点' }).locator('td').nth(2)).toContainText('+');
  // 修正（上書き）
  await page.getByRole('button', { name: '修正する' }).click();
  await expect(page.locator('.edit-banner')).toBeVisible();
  await page.locator('.nature-grid button', { hasText: 'いじっぱり' }).click();
  await page.locator('#checkBtn').click();
  await expect(page.locator('#result .rank-big')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: '上書き保存' }).click();
  const recs = await page.evaluate(() => JSON.parse(localStorage.getItem('pks2_records')!));
  expect(recs.length).toBe(1);
  expect(recs[0].id).toBe(id);
  expect(recs[0].nature).toBe('いじっぱり');
  expect(errors).toEqual([]);
});

test('アイテムのページ：一覧・ランクの変化・計画・ミントの集計・使った', async ({ page }) => {
  const errors = errorsOf(page);
  await judge(page, 'えるふーん', ['おてつだいスピードS', '食材確率アップS'], 'さみしがり');
  await page.getByRole('button', { name: '保存する' }).click();
  await judge(page, 'ばたふりー', ['スキル確率アップS'], 'いじっぱり');
  await page.getByRole('button', { name: '保存する' }).click();
  await page.goto('#items');
  await expect(page.locator('.use-row').first()).toBeVisible();
  await expect(page.locator('.use-row').first().locator('.use-rank')).toContainText('→', { timeout: 30_000 });
  // まっしろミントは「補正なし」にするだけ（好きな性格には変えない）
  await expect(page.locator('.use-what', { hasText: /→(?!補正なし)[ぁ-ん]+$/ })).toHaveCount(0);
  await page.getByRole('button', { name: '計画を作る' }).click();
  await expect(page.locator('.card', { hasText: '持っている数で計画' }).locator('.next-steps li').first()).toBeVisible();
  await expect(page.locator('.card', { hasText: 'まっしろミントのまとめ' })).toBeVisible();
  const before = await page.evaluate(() => localStorage.getItem('pks2_records'));
  // サブスキルのたねで上がる候補が2つ以上なら、どれが上がったかを選ぶためにダッシュボードが開く。そうでなければそのまま上書き
  await page.locator('.use-row').first().getByRole('button', { name: '使った' }).click();
  await expect.poll(async () => (await page.evaluate(() => localStorage.getItem('pks2_records'))) !== before || await page.locator('#item-sim').isVisible()).toBe(true);
  await page.keyboard.press('Escape');
  await page.goto('#items');
  // 行を押すとダッシュボードの「使ったら」がその中身で開く
  await page.locator('.use-main').first().click();
  await expect(page.locator('#item-sim .sim-tbl')).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test('見やすさ：結果の板・たたむカード・文字の大きさ・下のタブ・案内・ダークの色', async ({ page }, info) => {
  const errors = errorsOf(page);
  const phone = info.project.name === 'phone';
  await page.goto('#checker');
  // はじめての案内（閉じると出ない）
  await expect(page.locator('.page-hint')).toBeVisible();
  await page.getByRole('button', { name: 'この案内を閉じる' }).click();
  await expect(page.locator('.page-hint')).toHaveCount(0);
  // 食材構成はたたんである → 押すと開く
  await expect(page.locator('#cardIng select')).toHaveCount(0);
  await page.locator('#cardIng .fold-btn').click();
  await expect(page.locator('#cardIng select').first()).toBeVisible();
  // 判定 → スマホは下から結果の板。そこから保存できる
  await page.locator('#cardPoke input[type=search]').fill('えるふーん');
  await page.locator('.nature-grid button', { hasText: 'ひかえめ' }).click();
  await page.locator('#checkBtn').click();
  await expect(page.locator('#result .rank-big')).toBeAttached({ timeout: 20_000 });
  if (phone) {
    await expect(page.locator('.peek .rb')).toBeVisible();
    await page.getByRole('button', { name: 'この個体を保存' }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('pks2_records') || '[]').length)).toBe(1);
    await page.getByRole('button', { name: 'くわしく見る' }).click();
    await expect(page.locator('.peek')).toHaveCount(0);
  } else {
    await expect(page.locator('.peek')).toHaveCount(0);
  }
  // 設定：文字の大きさ・下のタブ
  await page.goto('#settings');
  await page.locator('.seg button', { hasText: '大' }).click();
  await expect(page.locator('.app')).toHaveClass(/fs-l/);
  await page.locator('.tab-pick .chip', { hasText: '手持ち' }).click();
  await page.locator('.tab-pick .chip', { hasText: 'アイテム' }).click();
  if (phone) await expect(page.locator('.tabbar button', { hasText: 'アイテム' })).toBeVisible();
  // ダークでも文字と背景の差が足りている
  await page.emulateMedia({ colorScheme: 'dark' });
  const found: string[] = [];
  for (const h of ['home', 'checker', 'box', 'items', 'dex', 'cook', 'research', 'grow']) {
    await page.goto('#' + h);
    await page.waitForTimeout(900);
    await page.addScriptTag({ content: axeSrc });
    const res = await page.evaluate(async () => {
      const r = await (window as unknown as { axe: { run: (o: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe.run({ runOnly: ['color-contrast'] });
      return r.violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`);
    });
    found.push(...res.map(x => '#' + h + ' ' + x));
  }
  expect(found).toEqual([]);
  expect(errors).toEqual([]);
});

test('第3弾：声で入力・サブスキル解放・表・整理・育成のまとめ・リサーチ・フィールドのおすすめ', async ({ page }) => {
  const errors = errorsOf(page);
  // 声・文字で入力
  await page.goto('#checker');
  await page.getByRole('button', { name: '🎤 声・文字で' }).click();
  await page.getByLabel('声・文字の入力').fill('エルフーン さみしがり おてスピS 食材確率S スキル確率M');
  await expect(page.locator('.voice-parse')).toContainText('おてつだいスピードS・食材確率アップS・スキル確率アップM');
  await page.getByRole('button', { name: '入力欄に入れる' }).click();
  await expect(page.locator('.nature-grid button.on, .nature-grid button[aria-pressed="true"]').first()).toContainText('さみしがり');
  // Lv50までで判定して保存（3匹：同じポケモンで整理の候補ができる）
  await page.locator('.seg button', { hasText: 'Lv50まで' }).first().click();
  await page.locator('#checkBtn').click();
  await expect(page.locator('#result .rank-big')).toBeAttached({ timeout: 20_000 });
  await page.getByRole('button', { name: '保存する', exact: true }).click();
  for (const nat of ['おくびょう', 'ずぶとい']) {
    await judge(page, 'えるふーん', [], nat);
    await page.getByRole('button', { name: '保存する', exact: true }).click();
  }
  // 手持ち：Lvを入れると、開いたサブスキルを知らせる
  await page.goto('#box');
  const first = page.locator('.rec-card', { hasText: 'さみしがり' });
  await first.getByLabel(/いまのレベル/).fill('60');
  await page.waitForTimeout(1500);
  await first.getByLabel(/いまのレベル/).fill('70');
  await expect(page.locator('.toast')).toContainText('4つ目のサブスキル', { timeout: 5000 });
  await expect(first.locator('.review-line')).toBeVisible();
  // 表で比べる
  await page.locator('.seg button', { hasText: '表で比べる' }).click();
  await expect(page.locator('.box-tbl tbody tr')).toHaveCount(3);
  await page.locator('.th-btn', { hasText: '総合点' }).click();
  await expect(page.locator('.box-tbl th[aria-sort]')).toHaveCount(1);
  await page.locator('.seg button', { hasText: 'カードで見る' }).click();
  // ボックス整理
  await page.locator('#cardCleanup .fold-btn').click();
  await expect(page.locator('.cut-row').first()).toBeVisible();
  // 育成中のまとめ
  const second = page.locator('.rec-card', { hasText: 'おくびょう' });
  await second.getByLabel('状態').selectOption('育成中');
  await second.getByLabel(/いまのレベル/).fill('20');
  await page.waitForTimeout(300);
  await page.goto('#grow');
  await expect(page.locator('.grow-order li')).toHaveCount(1);
  // 見直す → 上限Lv80で開く
  await page.goto('#box');
  await page.locator('.rec-card', { hasText: 'さみしがり' }).getByRole('button', { name: '見直す' }).click();
  await expect(page.locator('.edit-banner')).toBeVisible();
  // チームに入れてから、リサーチを記録 → フィールドのおすすめ
  await page.goto('#box');
  await page.locator('.rec-card').first().getByRole('button', { name: 'チームに入れる' }).click();
  await expect(page.locator('.toast')).toContainText('枠目に');
  await page.goto('#research');
  await page.getByLabel('出会ったポケモンを名前で探す').fill('ぴかちゅう');
  await page.getByLabel('出会ったポケモンを名前で探す').press('Enter');
  await page.getByRole('button', { name: '記録する' }).click();
  await expect(page.locator('.rs-row')).toHaveCount(1);
  await expect(page.locator('.rs-mon').first()).toContainText('ピカチュウ');
  await expect(page.locator('.frec-best b').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('読み取りに使ったスクショを個体と一緒に残す（AIの返事はテスト用の作り物）', async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto('#checker');
  await page.evaluate(() => { const k = 'pks2_settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.ai = { provider: 'gemini', key: 'test-key', model: '' }; localStorage.setItem(k, JSON.stringify(s)); });
  await page.route('https://generativelanguage.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ pokemon: 'エルフーン', level: 30, nature: 'さみしがり', subskills: ['おてつだいスピードS', '食材確率アップS', null, null, null], ingredients: null, skillLevel: null }) }] } }] }) }));
  await page.reload();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  await page.locator('#cardPoke input[type=file]').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#cardPoke .callout')).toContainText('読み取りました');
  await page.locator('#checkBtn').click();
  await expect(page.locator('#result .rank-big')).toBeAttached({ timeout: 20_000 });
  await page.getByRole('button', { name: '保存する', exact: true }).click();
  await page.goto('#box');
  await page.locator('.rec-card .hd').first().click();
  await expect(page.locator('.shot-thumb img')).toBeVisible();
  expect(errors).toEqual([]);
});

test('点検：キーボードで使える（ダイアログのフォーカス・Esc・本文へ）・名前の候補', async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto('#checker');
  // 名前の候補（「いーぶい」でイーブイが選ばれる）
  await page.locator('#cardPoke input[type=search]').fill('いーぶい');
  await expect(page.locator('#cardPoke select[aria-label="ポケモン"]')).toHaveValue('イーブイ');
  // 声・文字の入力：開くと入力欄にフォーカス、Escで閉じてボタンに戻る
  const btn = page.getByRole('button', { name: '🎤 声・文字で' });
  await btn.click();
  await expect(page.getByLabel('声・文字の入力')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal')).toHaveCount(0);
  await expect(btn).toBeFocused();
  // さがす：Tab が中にとどまる
  await page.keyboard.press('Control+k');
  await expect(page.locator('.pal input')).toBeFocused();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('.pal'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('.pal')).toHaveCount(0);
  // 本文へ
  await page.goto('#home');
  await page.reload();
  await page.locator('body').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('a.skip')).toBeFocused();
  expect(errors).toEqual([]);
});
