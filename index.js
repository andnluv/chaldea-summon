// 칼데아 소환실 (SillyTavern third-party extension)
import { ASC_KO, CLASS, MAX_ASC, MAX_BOND, MAX_SEALS, ascOf, bondOf, candidates, contractOf, editContract, endEpisode, episodeOf, eventPrompt, formOf, formPrompt, growBonds, history, knownOf, label, newState, note, prepareAscend, prepareEpisode, prepareSeal, readMasters, recoverSeal, release, rosterPrompt, sealsOf, settle, undo } from './core.js';

const KEY = 'chaldea_summon';
const ctx = () => SillyTavern.getContext();
let servants = [], byNo = new Map(), dialog;

const card = () => { const c = ctx(); return c.groupId ? null : c.characters?.[c.characterId]; };
/** 카드의 마스터 목록. 고른 모습(성별 등)이 있으면 그 문양을 쓴다. */
const masters = () => readMasters(card()?.data?.extensions?.[KEY]).map(m => { const f = formOf(read(), m); return f?.seal ? { ...m, seal: f.seal, sealColor: f.sealColor } : m; });
const labelOf = id => (masters().find(m => m.id === id) ?? masters()[0]).label;

/** 전용 카드에서만 동작한다: 카드 extensions.chaldea_summon이 있거나 이름이 칼데아/カルデア */
function isActive() {
    const ch = card();
    return !!ch && (!!ch.data?.extensions?.[KEY] || /^(칼데아|カルデア)$/.test(ch.name || ''));
}
const read = () => ctx().chatMetadata?.[KEY] ?? newState();
async function write(st) {
    // 메시지를 지워 번호가 밀려도 기록에서 찾아갈 수 있게 보낸 때를 함께 적는다.
    // 답변은 스와이프하거나 이어 쓰면 때가 바뀌므로, 그 앞 메시지의 것(p)도 적는다.
    const chat = ctx().chat ?? [];
    for (const e of st.log ?? []) if (e.at != null && e.k === undefined) {
        e.k = chat[e.at]?.send_date ?? null;
        if (chat[e.at] && !chat[e.at].is_user && chat[e.at - 1]) e.p = chat[e.at - 1].send_date;
    }
    ctx().chatMetadata[KEY] = st;
    sync();
    draw();
    await ctx().saveMetadata();
}

function sync() {
    const c = ctx(), on = isActive(), st = on ? read() : newState();
    // position 1 = 채팅 안. 결과 프롬프트는 scan을 켜서 그 서번트의 로어북 항목도 함께 불러온다.
    c.setExtensionPrompt(KEY + '_roster', on ? [formPrompt(st, masters(), c.name1), rosterPrompt(st, byNo, masters(), c.name1)].filter(Boolean).join('\n\n') : '', 1, 4, false, 0);
    c.setExtensionPrompt(KEY + '_result', on ? eventPrompt(st, byNo, masters(), c.name1) : '', 1, 0, true, 0);
    document.getElementById('cs_menu')?.classList.toggle('cs-hidden', !on);
}

/** 유저가 이어서 보낸 시점에 직전 답변(고른 스와이프)을 한 번만 세어 인연을 쌓는다. */
function countBonds(st, id) {
    const chat = ctx().chat ?? [], texts = [];
    for (let i = id - 1; i > (st.seen ?? -1) && chat[i] && !chat[i].is_user; i--) if (!chat[i].is_system) texts.push(chat[i].mes ?? '');
    st.seen = id;
    return texts.length ? growBonds(st, byNo, texts.join('\n'), id - 1) : [];
}

async function onMessageSent(messageId) {
    if (!isActive()) return;
    const id = Number(messageId), st = structuredClone(read()), had = st.pending;
    const closer = countBonds(st, id).map(c => `${label(byNo.get(c.no))} · 인연 ${bondOf(c)}`), tell = () => closer.forEach(t => toastr.info(t, '인연이 깊어졌습니다'));
    if (!had) st.last = null;
    const done = had && settle(st, servants, masters(), id);
    if (had && !done) toastr.warning('조건이 맞지 않아 진행하지 않았습니다. 칼데아 소환실에서 준비를 다시 해 주세요.');
    await write(st);
    if (!done) return tell();
    let shown;   // 소환 연출이 화면을 덮으므로 다른 알림은 끝난 뒤에 띄운다. 답변 생성이 늦어지지 않게 기다리지는 않는다.
    const name = label(done.s);
    if (done.method === 'seal') toastr.success(`남은 영주 ${sealsOf(st, st.last.master)}획`, '영주를 사용했습니다');
    else if (done.method === 'episode') toastr.success(name, '막간의 이야기를 시작합니다');
    else if (done.method === 'ascend') toastr.success(`${name} · ${ASC_KO[ascOf(contractOf(st, done.s.no))]}`, '영기재림');
    else shown = showSummon(done.s, st.last.master);
    void Promise.resolve(shown).then(tell);
    if (done.s && done.method !== 'episode') void paintAuto(done.s.no, ascOf(contractOf(st, done.s.no)), shown);
}

/** 메시지를 지우면 그 자리를 다시 셀 수 있게 한다. */
async function onMessageDeleted() {
    if (!isActive()) return;
    const st = read(), end = (ctx().chat?.length ?? 0) - 1;
    if ((st.seen ?? -1) > end) await write({ ...structuredClone(st), seen: end });
}

// ---------- 화면 ----------
/** 테마 파일은 themes/<이름>.css. 고른 것 하나만 불러온다. */
const THEMES = { anniversary: '애니버서리 블론드', chaldea: '마술예장 칼데아' };
const FONTS = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;500&family=Noto+Serif+KR:wght@400;500&display=swap';
const LINE = {
    saber: 'M12 2l2.2 3.200V15H9.800V5.200zM6 15h12M12 15v7M10.5 22h3',
    archer: 'M7 3c9.5 3 9.5 15 0 18zM3.5 12h17M17.5 9l3 3-3 3',
    lancer: 'M3.5 20.5 14 10M12.5 6.5 21 3l-3.5 8.5zM7 13.5l3.5 3.5',
    rider: 'M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 1 0-17 0M9.5 12a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M12 3.5v6M12 14.5v6M3.5 12h6M14.5 12h6',
    caster: 'M12 6.5C9.5 4.5 6.5 4 3 4.500v13.500c3.5-.5 6.5 0 9 2 2.5-2 5.5-2.5 9-2V4.500c-3.5-.5-6.5 0-9 2zM12 6.500V20',
    assassin: 'M4.5 4.500c5 1.5 10 1.5 15 0C20 12 17.5 17.5 12 21 6.5 17.5 4 12 4.5 4.500zM7.5 10l3.5 1.500M16.5 10 13 11.5',
    berserker: 'M12 2.500v19M12 5C9 5 6.5 4.5 4.5 3 3 6.5 3 10.5 4.5 14c2-1.5 4.5-2 7.5-2M12 5c3 0 5.5-.5 7.5-2 1.5 3.5 1.5 7.5 0 11-2-1.5-4.5-2-7.5-2',
    ruler: 'M12 3v17.500M8 20.500h8M4.5 6h15M5 6l-3 7.500h6zM19 6l-3 7.500h6z',
    avenger: 'M12.5 2.500c.5 4.5 6 6.5 6 12a6.5 6.5 0 0 1-13 0c0-2.5 1-4 2.5-5.5.3 1.5 1 2.5 2 3 0-3.5.5-6.5 2.5-9.500z',
    alterEgo: 'M3 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0M9 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0',
    moonCancer: 'M20 14.500A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.500z',
    foreigner: 'M12 2.500c.8 6 3.5 8.7 9.5 9.5-6 .8-8.7 3.5-9.5 9.5-.8-6-3.5-8.7-9.5-9.5 6-.8 8.7-3.5 9.5-9.500z',
    pretender: 'M6 8.500a6 6 0 1 0 12 0 6 6 0 1 0-12 0M12 14.500v7M9 21.500h6M9.5 9.500l3-3',
    none: 'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 7.500l4 6.500H8z',
    class: 'M6 3.500h12v17H6zM12 8l3 4-3 4-3-4z',
    catalyst: 'M8 3.500h8l3 4.500-7 12.500L5 8zM5 8h14M9.500 8l2.500 12 2.500-12',
    find: 'M4 10.500a6.500 6.500 0 1 0 13 0 6.500 6.500 0 1 0-13 0M15.500 15.500l5 5', back: 'M14.5 5.5 8 12l6.500 6.500', minus: 'M7 12h10', plus: 'M7 12h10M12 7v10',
};
const WAYS = { none: ['촉매 없이', '인연이 닿는 서번트'], class: ['클래스 지정', '고른 클래스에서 한 명'], catalyst: ['촉매 사용', '유물과 이어진 서번트'] };
const RANGE = [['모든 클래스', '엑스트라 클래스 포함'], ['기본 일곱 클래스', '세이버부터 버서커까지']];
const BOND_KO = [[10, '둘도 없는 인연'], [8, '깊은 신뢰'], [6, '속내를 나눔'], [4, '등을 맡김'], [2, '익숙한 사이'], [1, '얼굴을 익힘'], [0, '첫 대면']];
const bondWord = n => BOND_KO.find(([min]) => n >= min)[1];
const nameKo = s => s ? s.ko || s.ja : '알 수 없는 서번트';
const classKo = s => CLASS[s?.cls]?.[0] ?? '';
const fold = t => String(t ?? '').normalize('NFKC').toLowerCase().replace(/[\s・·=＝#]/g, '');
const matches = (s, q) => [s?.ko, s?.ja, classKo(s)].some(t => fold(t).includes(q)) || String(s?.no) === q;
const LIMIT = 40;

/** 화면 상태. 채팅을 바꾸면 처음으로 돌아간다. 저장되는 값은 read()와 prefs()에만 있다. */
const fresh = () => ({
    view: 'summon', no: null, asc: 0, text: null, back: 'summon', from: 'list', master: null, method: 'none', cls: 'saber', extra: true, fun: false,
    catalyst: { q: '', no: null }, add: { q: '', no: null }, q: '',
    compose: false,   // 방금 끝난 일이 있어도 새 소환을 고르는 중
    draft: null,      // 쓰던 「지금 모습」 { no, text }
    ask: null,        // 아래쪽에 띄운 물음 { text, acts: [[단추, 할 일]] }
    say: '',          // 위쪽에 띄운 한 줄 안내
});
let ui = fresh(), drawn = '';
const prefs = () => {
    const p = ctx().extensionSettings[KEY] ??= {};
    if (!THEMES[p.theme]) p.theme = Object.keys(THEMES)[0];
    p.pics ??= {};
    return p;
};
/** 재림 단계에 넣은 그림. 없으면 앞 단계의 그림을 쓴다. pics의 열쇠는 재림 전이 '번호', 그 뒤는 '번호:단계' */
const picKey = (no, asc) => asc ? `${no}:${asc}` : String(no);
function picOf(no, asc) {
    const { pics } = prefs();
    for (let i = asc; i >= 0; i--) if (pics[picKey(no, i)]) return pics[picKey(no, i)];
    return null;
}
/** 화면을 옮기거나 고른 값을 바꾼다. 떠 있던 물음과 안내는 닫는다. */
const go = patch => { Object.assign(ui, { ask: null, say: '' }, patch); draw(); };
const say = text => go({ say: text });
const masterOf = id => masters().find(m => m.id === id) ?? masters()[0];

function h(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) if (v !== undefined) k in e ? e[k] = v : e.setAttribute(k, v);
    e.append(...kids.flat(2).filter(k => k != null && k !== false));
    return e;
}
function icon(name) {
    const t = document.createElement('template');
    t.innerHTML = `<svg class="cs-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${LINE[name] ?? LINE.none}"/></svg>`;
    return t.content.firstChild;
}
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const span = (className, ...kids) => h('span', { className }, ...kids);
const small = (...kids) => h('small', {}, ...kids);
const button = (id, text, onclick, className = 'cs-pill') => h('button', { type: 'button', id, className, onclick }, text);
const jaName = s => s?.ko ? h('small', { className: 'cs-ja', lang: 'ja' }, s.ja) : null;
const nameCell = s => span('cs-nm' + (nameKo(s).length > 11 ? ' is-long' : ''), h('b', {}, nameKo(s)), small(classKo(s)));
/** 소제목 줄. rest는 줄 오른쪽에 놓인다. */
const head = (title, ...rest) => h('div', { className: 'cs-hd' }, h('h2', {}, title), ...rest);
/** 라디오 한 칸. 방향키 이동은 브라우저가 처리한다. */
const tile = (name, value, on, className, pick, ...kids) => h('label', { className: `cs-tile ${className}${on ? ' is-on' : ''}` },
    h('input', { type: 'radio', name, value, checked: on, id: `${name}_${value}`, onchange: pick }), ...kids);

// ----- 테마 -----
let theme = '';
/** 테마 파일을 다 읽은 뒤에 화면을 바꿔 꾸미지 않은 화면이 비치지 않게 한다. */
async function loadTheme() {
    const want = prefs().theme;
    if (theme === want) return;
    const old = document.getElementById('cs_theme');
    const link = h('link', { rel: 'stylesheet', id: 'cs_theme', href: new URL(`./themes/${want}.css`, import.meta.url).href });
    const ok = await new Promise(done => { link.onload = () => done(true); link.onerror = () => done(false); document.head.append(link); });
    if (!ok) { link.remove(); throw new Error('테마 파일을 읽지 못했습니다.'); }
    old?.remove();
    theme = want;
}
async function setTheme(name) {
    const p = prefs(), before = p.theme;
    p.theme = name;
    try { await loadTheme(); } catch (e) { p.theme = before; return say(e.message); }
    ctx().saveSettingsDebounced();
    draw();
}

const fonts = () => document.getElementById('cs_fonts') ?? document.head.append(h('link', { rel: 'stylesheet', id: 'cs_fonts', href: FONTS }));
async function open() {
    if (!isActive()) return;
    fonts();
    try { await loadTheme(); } catch (e) { return void toastr.error(e.message, '칼데아 소환실'); }
    if (dialog.open) return;
    ui = { ...fresh(), draft: ui.draft, master: (read().pending ?? read().last)?.master ?? null };
    dialog.showModal();
    draw();
}

function build() {
    dialog = h('dialog', { id: 'cs_dialog', 'aria-label': '칼데아 소환실' });
    // 글자를 끌어 고르다 바깥에서 손을 떼도 닫히지 않게, 누른 곳과 뗀 곳이 모두 바깥일 때만 닫는다.
    let outside = false;
    dialog.onpointerdown = e => { outside = e.target === dialog; };
    dialog.onclick = e => { if (outside && e.target === dialog) dialog.close(); };
    dialog.onkeydown = e => e.stopPropagation();   // 채팅 화면의 단축키와 겹치지 않게
    document.body.append(dialog);
}

// ----- 할 일 -----
const change = async fn => { const st = structuredClone(read()); if (fn(st) === false) return false; await write(st); return true; };
const ask = (text, ...acts) => { ui.say = ''; ui.ask = { text, acts }; draw(); dialog.querySelector('.cs-foot button')?.focus({ preventScroll: true }); };
const KEEP = ['그대로 두기', () => go({})];

/** 다음 메시지에서 할 일을 준비한다. 준비는 통틀어 하나뿐이라, 이미 있으면 바꿀지 먼저 묻는다. */
async function prepare(fn, title, message, sure = false) {
    const cur = read().pending;
    if (cur && !sure) return ask(`${entryOf(read()).title}입니다. 이 준비로 바꿀까요?`, KEEP, ['바꾸기', () => prepare(fn, title, message, true)]);
    ui.ask = null;
    if (!await change(fn)) return say('지금은 준비할 수 없습니다.');
    dialog.close();
    toastr.info(message, title);
}
const ascend = no => prepare(st => prepareAscend(st, no), '재림 준비 완료', '다음에 보내는 메시지에서 재림합니다.');
const startEpisode = no => prepare(st => prepareEpisode(st, no, masters()), '막간 준비 완료', '다음에 보내는 메시지부터 막간의 이야기가 시작됩니다.');
const useSeal = id => prepare(st => prepareSeal(st, id), '영주 준비 완료', '다음 메시지에 누구에게 무엇을 명하는지 적어 주세요.');
const cancel = () => { ui.compose = true; ui.ask = null; return change(st => { st.pending = null; }); };

const form = () => ({ master: masterOf(ui.master).id, method: ui.method, cls: ui.cls, extra: ui.extra, fun: ui.fun, ...(ui.method === 'catalyst' && { no: ui.catalyst.no }) });
function arm() {
    const o = form();
    if (o.method === 'catalyst' && !o.no) return say('촉매로 부를 서번트를 골라 주세요.');
    if (!candidates(servants, read(), o).length) return say('조건에 맞는 서번트가 없습니다. 이미 계약했는지 확인해 주세요.');
    ui.catalyst = { q: '', no: null };
    return prepare(st => { st.pending = o; }, '소환 준비 완료', '다음에 보내는 메시지가 소환 영창이 됩니다.');
}
async function undoLast() {
    if (await change(undo)) say('취소했습니다. 채팅에 남은 장면은 직접 지워 주세요.');
}
async function addDirect() {
    const no = ui.add.no, master = masterOf(ui.master).id;
    if (!no) return say('추가할 서번트를 골라 주세요.');
    if (!await change(st => contractOf(st, no) ? false : void (st.contracts.push({ no, master, at: null, left: false }), note(st, 'add', { no, m: master })))) return say('이미 계약한 서번트입니다.');
    go({ view: 'list', q: '', add: { q: '', no: null } });
}
async function saveLook() {
    const { no, text } = ui.draft;
    ui.draft = null;
    await change(st => editContract(st, no, { look: text }));
}
/** 지금 채팅의 마지막 메시지 번호 */
const lastId = () => (ctx().chat?.length || 0) - 1;
const leave = no => ask('계약을 해제하면 재림과 인연이 처음으로 돌아갑니다.', KEEP, ['계약 해제', async () => { go({ view: 'list', no: null, draft: null }); await change(st => release(st, no, lastId())); }]);

// ----- 서번트 그림 -----
const api = (path, body) => fetch('/api/images/' + path, { method: 'POST', headers: ctx().getRequestHeaders(), body: JSON.stringify(body) });
async function forgetPicture(key) {
    const p = prefs(), old = p.pics[key];
    delete p.pics[key];
    ctx().saveSettingsDebounced();
    if (old) await api('delete', { path: old }).catch(() => {});
}
/** 화면에 쓰는 크기로 줄여 서버에 저장한다. */
async function keepPicture(no, asc, blob) {
    const bmp = await createImageBitmap(blob), k = Math.min(1, 1216 / Math.max(bmp.width, bmp.height));
    const c = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const [, format, image] = c.toDataURL('image/webp', .88).match(/^data:image\/(\w+);base64,(.+)$/);
    const r = await api('upload', { image, format, ch_name: 'chaldea-summon', filename: `servant_${no}_${asc}_${Date.now()}` });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const { path } = await r.json();
    await forgetPicture(picKey(no, asc));
    prefs().pics[picKey(no, asc)] = path;
    ctx().saveSettingsDebounced();
}
function choosePicture(no, asc) {
    const input = h('input', { type: 'file', accept: 'image/*' });
    input.onchange = async () => {
        const file = input.files[0];
        if (!file) return;
        try {
            await keepPicture(no, asc, file);
            go({});
        } catch (e) { say(`그림을 넣지 못했습니다. (${e.message})`); }
    };
    input.click();
}

// ----- 그림 만들기(NovelAI) -----
// SillyTavern에 저장된 NovelAI 키로 SillyTavern 서버가 요청한다. 이 확장은 키를 읽지 않는다.
const MODELS = { 'nai-diffusion-5-full': 'V5 Full', 'nai-diffusion-5-curated': 'V5 Curated', 'nai-diffusion-4-5-full': 'V4.5 Full', 'nai-diffusion-4-5-curated': 'V4.5 Curated' };
const IMAGE = { model: 'nai-diffusion-5-full', steps: 28, scale: 6, sampler: 'k_euler_ancestral', style: 'anime coloring, soft cel shading, detailed eyes, simple background', negative: 'lowres, worst quality, bad quality, bad anatomy, bad hands, extra digits, multiple views, text, logo, watermark, signature', auto: false };
/** 화면에서 고친 값 > 카드의 extensions.chaldea_summon.image > 기본값 */
function brush() {
    const mine = card()?.data?.extensions?.[KEY]?.image, o = { ...IMAGE };
    for (const from of [mine, prefs().image]) for (const k of Object.keys(IMAGE)) if (typeof from?.[k] === typeof IMAGE[k]) o[k] = from[k];
    if (!MODELS[o.model]) o.model = IMAGE.model;
    o.steps = Math.min(28, Math.max(1, Math.round(o.steps) || IMAGE.steps));   // 28스텝까지만 Opus에서 Anlas를 쓰지 않는다
    return o;
}
const setBrush = patch => { prefs().image = { ...prefs().image, ...patch }; ctx().saveSettingsDebounced(); };
let tags = null;
async function loadTags() {
    if (tags) return;
    const r = await fetch(new URL('./tags.json', import.meta.url));
    if (!r.ok) throw new Error('태그 목록을 읽지 못했습니다.');
    tags = await r.json();
}
/** 재림 단계의 모습: 재림 전, 1~2차, 3차, 최종 */
const lookOf = asc => [0, 1, 1, 2, 3][asc];
/** ?: 확인된 태그가 없음, ~: 이름 태그가 없어 공식 그림의 생김새로 적음 */
const knownTag = no => !!tags?.[no] && !tags[no][1].startsWith('?');
const POSE = 'fate/grand order, cowboy shot, standing, looking at viewer';
/** 그릴 내용의 처음 값. 이름과 재림 단계의 태그를 강조한다. 재림 태그가 있으면 이름에 딸린 기본 옷보다 앞서도록 더 세게 준다. */
function basic(no, asc) {
    const [who, name, ...looks] = tags[no] ?? ['1other', ''], drawn = name.startsWith('~');
    // 공식 그림이 앞 단계와 같거나 옷을 따로 적지 않은 단계는 앞 단계의 것을 쓴다.
    const look = looks.slice(0, lookOf(asc) + 1).findLast(Boolean)?.replace(/^\?/, '');
    if (look?.startsWith('solo,')) return ['1other', look, POSE].join(', ');   // 둘이 한 사람으로 합쳐지는 단계
    return [who, /^1(girl|boy|other)$/.test(who) && (drawn || !name.includes(',')) ? 'solo' : '', drawn ? name.slice(1) : look === name ? '' : `${look ? 1.5 : 2}::${name.replace(/^\?/, '')}::`, look && `${drawn ? 1.3 : 2}::${look}::`, POSE].filter(Boolean).join(', ');
}
/** 고친 적이 있으면 고친 내용을 쓴다. 0.4.0까지 저절로 적힌 가중치 없는 내용은 고친 것으로 보지 않는다. */
function subject(no, asc) {
    const saved = prefs().prompts?.[picKey(no, asc)], [who, name, ...looks] = tags[no] ?? ['1other', ''];
    const old = [null, ...looks.slice(0, 4)].some(l => ['', 'solo, '].some(solo => saved === `${who}, ${solo}${name.replace(/^[?~]/, '')}, ${l ? l + ', ' : ''}${POSE}`));
    return saved && !old ? saved : basic(no, asc);
}
let job = null;                 // 그리는 중인 그림 { key, stop }. 한 번에 한 장만 만든다.
const made = new Map();         // 만들었지만 아직 쓰기로 하지 않은 그림: 열쇠 → { blob, url }
const drop = key => { URL.revokeObjectURL(made.get(key)?.url); made.delete(key); };
async function paint(no, asc, text) {
    if (job) throw new Error('다른 그림을 만드는 중입니다.');
    const o = brush(), stop = new AbortController(), mine = job = { key: picKey(no, asc), stop }, late = setTimeout(() => stop.abort(), 150000);
    draw();
    try {
        const r = await fetch('/api/novelai/generate-image', { method: 'POST', headers: ctx().getRequestHeaders(), signal: stop.signal, body: JSON.stringify({
            prompt: [text, o.style.trim(), 'rating:general', 'very aesthetic, masterpiece, no text'].filter(Boolean).join(', '), negative_prompt: ['nsfw', o.negative.trim()].filter(Boolean).join(', '),
            model: o.model, sampler: o.sampler, scheduler: 'karras', steps: o.steps, scale: o.scale, width: 832, height: 1216 }) });
        if (r.status === 400) throw new Error('SillyTavern의 API 연결에서 NovelAI 키를 먼저 저장해 주세요.');
        const data = await r.text();
        if (!r.ok || !/^[A-Za-z0-9+/=\s]{1000,}$/.test(data)) throw new Error('NovelAI가 그림을 만들지 못했습니다. 구독 상태와 모델을 확인하고 잠시 뒤 다시 시도해 주세요.');
        return new Blob([Uint8Array.from(atob(data.trim()), x => x.charCodeAt(0))], { type: 'image/png' });
    } catch (e) {
        throw e.name === 'AbortError' ? new Error('그림 만들기를 멈췄습니다.') : e;
    } finally { clearTimeout(late); if (job === mine) job = null; }
}
/** 단추로 만들기. 결과를 보고 쓸지 정한다. 그사이 다른 화면으로 가도 결과는 남는다. */
async function paintNow(no, asc, text) {
    const key = picKey(no, asc), here = () => dialog.open && ui.view === 'paint' && picKey(ui.no, ui.asc) === key;
    const mine = prefs().prompts ??= {};
    if (text === basic(no, asc)) delete mine[key];
    else mine[key] = text;
    ctx().saveSettingsDebounced();
    ui.say = '';
    try {
        const blob = await paint(no, asc, text);
        drop(key);
        made.set(key, { blob, url: URL.createObjectURL(blob) });
        here() ? go({}) : toastr.success(`${nameKo(byNo.get(no))} · ${ASC_KO[asc]}`, '그림이 준비됐습니다');
    } catch (e) { here() ? say(e.message) : toastr.warning(e.message, '그림 만들기'); }
    draw();
}
/** 소환하거나 재림했을 때 저절로 만들기. 이미 그림이 있거나 모습이 달라지지 않는 단계면 만들지 않는다. */
async function paintAuto(no, asc, shown) {
    const key = picKey(no, asc), taken = () => prefs().pics[key] || made.has(key);
    if (!brush().auto || job || taken()) return;
    try {
        await loadTags();
        if (!knownTag(no) || (asc && (lookOf(asc) === lookOf(asc - 1) || !tags[no][2 + lookOf(asc)]))) return;
        const blob = await paint(no, asc, subject(no, asc));
        if (taken()) return draw();   // 그리는 사이에 직접 넣은 그림을 지킨다
        await keepPicture(no, asc, blob);
        draw();
        await shown;
        toastr.success(`${nameKo(byNo.get(no))} · ${ASC_KO[asc]}`, '그림을 넣었습니다');
    } catch (e) { draw(); await shown; toastr.warning(e.message, '그림 만들기'); }
}

/** 서번트 그림 자리. 그림이 없거나 파일이 사라졌으면 문양을 보인다. */
function picture(s, src, mark = icon(s?.cls)) {
    const fig = h('figure', { className: 'cs-pic' + (src ? ' has-pic' : '') }, src ? null : mark, h('i', { className: 'cs-frame' }));
    if (src) fig.prepend(h('img', { src: '/' + src.replace(/^\/+/, ''), alt: '', onerror: e => { fig.classList.remove('has-pic'); e.target.replaceWith(mark); } }));
    return fig;
}

// ----- 기록 -----
/** 있었던 일을 짧은 말로 바꾼다. */
const EVENTS = {
    summon: v => WAYS[v] ? `소환에 응답 (${WAYS[v][0]})` : '소환에 응답', add: () => '계약 목록에 추가', ascend: v => ASC_KO[v], bond: v => `인연 ${v}, ${bondWord(v)}`,
    episode: v => `막간 ${v}화 시작`, episode_end: v => `막간 ${v}화를 마침`, seal: v => `영주 사용, ${v}획 남음`, release: () => '계약 해제',
};
const eventText = e => (e && EVENTS[e.t]?.(e.v)) ?? '';
/** 기록이 가리키는 메시지의 지금 번호. 지워졌으면 -1 */
function whereIs(e) {
    const chat = ctx().chat ?? [];
    if (e.at == null || e.at < 0) return -1;
    if (!e.k || chat[e.at]?.send_date === e.k) return e.at < chat.length ? e.at : -1;
    const i = chat.findIndex(m => m.send_date === e.k), before = i < 0 && e.p ? chat.findIndex(m => m.send_date === e.p) : -1;
    return i >= 0 ? i : before >= 0 && before + 1 < chat.length ? before + 1 : -1;
}
const eventLine = e => `${e.no ? nameKo(byNo.get(e.no)) : labelOf(e.m)}, ${eventText(e)}`;
const dayOf = d => { const t = new Date(d); return t.toLocaleDateString('ko-KR', { ...(t.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }), month: 'long', day: 'numeric' }).replaceAll(' ', '\u00a0'); };
/** 그 일이 있었던 메시지로 채팅을 옮긴다. */
async function jump(id) {
    dialog.close();
    await ctx().executeSlashCommandsWithOptions(`/chat-jump ${id}`);
}

// ----- 소환 연출 -----
let stage = null, run = 0;
function endShow() {
    run++;   // 그림을 기다리느라 아직 뜨지 않은 연출도 그만둔다
    if (!stage) return;
    const e = stage;
    stage = null;
    clearTimeout(e.timer);
    removeEventListener('keydown', e.key, true);
    e.classList.add('is-leaving');
    setTimeout(() => e.remove(), 300);
    e.done();
}
/** 소환진이 돌고 카드가 뒤집혀 서번트가 나온다. 한 번 누르면 끝 장면으로, 다시 누르면 닫힌다. 닫히면 끝난다. */
async function showSummon(s, master, again = false) {
    const plain = () => again || toastr.success(`${label(s)} · ${classKo(s)}`, '소환에 응답했습니다');
    if (prefs().show === false && !again) return plain();
    fonts();
    try { await loadTheme(); } catch { return plain(); }
    endShow();
    const mine = run, src = picOf(s.no, 0);
    let img = src && h('img', { src: '/' + src.replace(/^\/+/, ''), alt: '' });
    if (img && await Promise.race([img.decode().then(() => false, () => true), new Promise(r => setTimeout(r, 1500, false))])) img = null;   // 파일이 사라졌으면 문양만 보인다
    if (mine !== run) return;
    const front = h('figure', { className: 'cs-pic' }, icon(s.cls), h('i', { className: 'cs-frame' }));
    const e = stage = h('div', { id: 'cs_show', popover: 'manual', role: 'status', className: matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.classList.contains('reduced-motion') ? 'is-done' : '' }, h('div', { className: 'cs-stage' + (nameKo(s).length > 13 ? ' is-long' : '') },
        h('div', { className: 'cs-altar' }, h('i', { className: 'cs-circle' }), h('i', { className: 'cs-circle is-inner' }), h('i', { className: 'cs-flash' }),
            h('div', { className: 'cs-card' }, h('i', { className: 'cs-back-face' }), h('div', { className: 'cs-front-face' }, front, img && h('figure', { className: 'cs-pic has-pic' }, img, h('i', { className: 'cs-frame' }))))),
        h('div', { className: 'cs-hero' }, h('p', {}, classKo(s), h('em', {}, '★'.repeat(s.r ?? 0))), h('b', {}, nameKo(s)), jaName(s), small(`${labelOf(master)}의 부름에 응답했습니다`))));
    // 연출이 끝나기 전이면 끝 장면을 보이고, 끝 장면이면 닫는다.
    const last = () => e.classList.contains('is-done') ? endShow() : (e.classList.add('is-done'), clearTimeout(e.timer), e.timer = setTimeout(endShow, 3500));
    e.onclick = last;
    e.key = k => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); endShow(); } };
    addEventListener('keydown', e.key, true);
    (dialog.open ? dialog : document.body).append(e);   // 창이 열려 있으면 창 밖은 눌리지 않는다
    e.showPopover?.();
    e.timer = setTimeout(last, 3000);
    await new Promise(r => { e.done = r; });
}

// ----- 화면 조각 -----
/** 대기 중이거나 방금 끝난 일: 제목, 안내, 적을 칸, 그림 */
function entryOf(st) {
    const o = st.pending ?? st.last, wait = !!st.pending, s = byNo.get(o.no), c = o.no && contractOf(st, o.no), who = ['마스터', labelOf(o.master)];
    const servant = ['서번트', span('cs-two', span('', nameKo(s)), jaName(s))];
    if (o.method === 'seal') return { title: wait ? '영주 대기 중' : '영주 사용 완료', note: wait ? '다음에 보내는 메시지에 누구에게 무엇을 명하는지 적어 주세요.' : '이번 답변에 영주의 효과가 담깁니다.',
        rows: [who, ['쓰는 영주', '1획'], [wait ? '쓰고 나면' : '남은 영주', `${Math.max(0, sealsOf(st, o.master) - (wait ? 1 : 0))}획`]], undo: '영주 되돌리기', mark: sealMark(masterOf(o.master), sealsOf(st, o.master)) };
    if (o.method === 'ascend') return { s, title: wait ? '재림 대기 중' : '재림 완료', note: wait ? '다음에 보내는 메시지에서 재림합니다.' : '모습이 바뀌었다면 서번트 화면의 「지금 모습」에 적어 두세요.',
        rows: [servant, ['재림', ASC_KO[ascOf(c) + (wait ? 1 : 0)]], who], undo: '재림 취소' };
    if (o.method === 'episode') return { s, title: '막간 대기 중', note: '다음에 보내는 메시지부터 막간의 이야기가 시작됩니다.', rows: [servant, ['막간', `${episodeOf(st, o.no, masters())?.n ?? ''}화`], who] };
    if (!wait) return { s, title: '소환 완료', note: '이번 답변에서 모습을 드러냅니다.', rows: [servant, ['클래스', `${classKo(s)} ★${s?.r ?? 0}`], who], undo: '소환 취소' };
    const whom = { none: o.extra ? '모든 클래스에서 한 명' : '기본 일곱 클래스에서 한 명', class: `${CLASS[o.cls]?.[0]} 한 명` }[o.method];
    return { s, title: '소환 대기 중', note: '다음에 보내는 메시지가 소환 영창이 됩니다.', mark: s ? undefined : icon(o.method === 'class' ? o.cls : 'none'),
        rows: [who, ['소환 방식', WAYS[o.method][0]], s ? servant : ['부를 서번트', whom], ...(o.fun && !s ? [['버전', '수영복·이벤트 포함']] : [])] };
}

/** 영주 문양. 카드에 그림 세 장이 있으면 그것을, 없으면 테마의 문양을 쓴다. 쓴 획부터 흐려진다. */
const sealMark = (m, n) => h('span', { className: 'cs-seal' + (m.seal ? ' is-own' : ''), 'aria-hidden': 'true' },
    times(MAX_SEALS, i => h('i', { className: i < MAX_SEALS - n ? 'is-used' : '', style: m.seal ? `--seal:url(${m.seal[i]});${m.sealColor ? `--seal-ink:${m.sealColor}` : ''}` : '' })));
function sealBox(st, id) {
    const m = masterOf(id), n = sealsOf(st, id);
    return h('div', { className: 'cs-seals' }, sealMark(m, n), h('p', {}, small(m.label), `영주 ${n}획`),
        h('div', { className: 'cs-act' }, n < MAX_SEALS && button('cs_seal_back', '1획 회복', () => change(s => recoverSeal(s, id))), n > 0 && st.pending?.method !== 'seal' && button('cs_seal_use', '1획 사용', () => useSeal(id))));
}

/** 모습(성별 등) 고르기와 마스터 바꾸기. 마스터는 둘이면 단추 하나, 셋부터는 고르는 칸 */
function switcher() {
    const all = masters(), now = masterOf(ui.master), other = all.find(m => m.id !== now.id), form = formOf(read(), now);
    return [form && h('label', { className: 'cs-pill cs-form' }, h('select', { id: 'cs_form', 'aria-label': `${now.label}의 모습`, onchange: e => { const id = e.target.value; void change(st => { (st.forms ??= {})[now.id] = id; }); } }, now.forms.map(f => h('option', { value: f.id, selected: f.id === form.id }, f.label))), h('i', {})), masterSwitch(all, now, other)];
}
function masterSwitch(all, now, other) {
    if (all.length < 2) return null;
    if (all.length === 2) return button('cs_who', `${other.label}로 바꾸기`, () => go({ master: other.id }));
    return h('select', { id: 'cs_who', className: 'cs-pill', 'aria-label': '마스터 바꾸기', onchange: e => go({ master: e.target.value }) }, all.map(m => h('option', { value: m.id, selected: m.id === now.id }, m.label)));
}

/** 서번트 찾기. 촉매 지정과 직접 추가가 함께 쓴다. */
function finder(state, name) {
    const box = h('div', { className: 'cs-found', id: `cs_${name}_found`, role: 'listbox', 'aria-label': '찾은 서번트' });
    const taken = new Set(read().contracts.filter(c => !c.left).map(c => c.no));
    const fill = () => {
        const q = fold(state.q), hit = servants.filter(s => !q || matches(s, q)), mine = byNo.get(state.no);
        const starts = s => [s.ko, s.ja].some(t => fold(t).startsWith(q));
        const list = (q ? [...hit.filter(starts), ...hit.filter(s => !starts(s))] : hit).filter(s => s !== mine).slice(0, LIMIT);
        box.replaceChildren(...[mine, ...list].filter(Boolean).map(s => h('button', { type: 'button', id: `cs_${name}_${s.no}`, className: 'cs-row' + (s === mine ? ' is-on' : ''), role: 'option', 'aria-selected': String(s === mine), disabled: taken.has(s.no),
            onclick: () => { state.no = s === mine ? null : s.no; go({}); } }, icon(s.cls), nameCell(s), span('cs-side-note', taken.has(s.no) ? '계약 중' : `★${s.r ?? 0}`))),
            ...(hit.length ? hit.length > LIMIT ? [h('p', {}, `이 밖에 ${hit.length - LIMIT}명이 더 있습니다. 이름을 적으면 좁혀집니다.`)] : [] : [h('p', {}, '찾는 서번트가 없습니다.')]));
    };
    fill();
    return h('div', { className: 'cs-finder' }, search(`cs_${name}_q`, '이름, 클래스로 찾기', state.q, q => { state.q = q; fill(); box.scrollTop = 0; }), box);
}
const search = (id, label, value, oninput) => h('label', { className: 'cs-find' }, icon('find'), h('input', { type: 'search', id, value, placeholder: label, 'aria-label': label, autocomplete: 'off', enterKeyHint: 'search', oninput: e => oninput(e.target.value) }));

// ----- 화면 -----
const VIEWS = {
    summon(st) {
        const m = masterOf(ui.master), o = form(), count = candidates(servants, st, o).length;
        // 준비한 일이나 방금 끝난 일은 그 마스터의 화면에만 보인다. 다른 마스터로 바꾸면 새 소환을 고를 수 있다.
        const doing = st.pending ?? (ui.compose ? null : st.last);
        if (doing && masterOf(doing.master).id === m.id) return status(st);
        const fun = h('button', { type: 'button', role: 'switch', id: 'cs_fun', className: 'cs-toggle', 'aria-checked': String(ui.fun), onclick: () => go({ fun: !ui.fun }) }, span('', '수영복·이벤트 버전 포함'), h('b', { 'aria-hidden': 'true' }, ui.fun ? '켜짐' : '꺼짐'), h('i', {}));
        const many = small(`후보 ${count}명`);
        const right = {
            none: () => [head('소환 범위', many), h('div', { className: 'cs-range' }, h('div', { className: 'cs-ways', role: 'radiogroup', 'aria-label': '소환 범위' }, RANGE.map(([t, d], i) => tile('cs_extra', i, ui.extra === !i, 'cs-way', () => go({ extra: !i }), icon(i ? 'saber' : 'foreigner'), span('cs-tx', h('b', {}, t), small(d)), h('i', {})))), fun)],
            class: () => [head('클래스', h('b', { className: 'cs-now' }, CLASS[ui.cls][0]), many), h('div', { className: 'cs-classes' }, h('div', { className: 'cs-grid', role: 'radiogroup', 'aria-label': '클래스' }, Object.entries(CLASS).map(([k, [ko]]) => tile('cs_cls', k, k === ui.cls, 'cs-cls', () => go({ cls: k }), icon(k), span('', ko)))), fun)],
            catalyst: () => [head('부를 서번트', h('b', { className: 'cs-now' }, ui.catalyst.no ? nameKo(byNo.get(ui.catalyst.no)) : '')), finder(ui.catalyst, 'cat')],
        }[ui.method]();
        return {
            top: [small('소환하는 마스터'), h('h1', { tabIndex: -1 }, m.label)], side: [switcher()],
            body: h('div', { className: 'cs-cols' },
                h('section', { className: 'cs-left' }, head('소환 방식'), h('div', { className: 'cs-ways is-three', role: 'radiogroup', 'aria-label': '소환 방식' }, Object.entries(WAYS).map(([k, [t, d]]) => tile('cs_method', k, k === ui.method, 'cs-way', () => go({ method: k }), icon(k), span('cs-tx', h('b', {}, t), small(d)), h('i', {})))),
                    theme === 'chaldea' && sealBox(st, m.id)),
                h('section', { className: 'cs-right is-' + ui.method }, ...right)),
            main: ['소환 준비', arm], seal: m.id,
        };
    },
    list(st) {
        const last = history(st)[0], all = masters(), list = st.contracts.filter(c => !c.left), owner = c => masterOf(c.master).id, box = h('div', { className: 'cs-groups' });
        const fill = () => {
            const q = fold(ui.q), hit = list.filter(c => !q || matches(byNo.get(c.no), q));
            box.replaceChildren(...all.map(m => [m, hit.filter(c => owner(c) === m.id).reverse()]).filter(([, cs]) => cs.length).map(([m, cs]) => h('section', { className: 'cs-group' }, head(m.label, small(`${cs.length}명`)), h('div', { className: 'cs-rows' }, cs.map(c => row(c))))),
                ...(hit.length ? [] : [h('div', { className: 'cs-none' }, h('p', {}, list.length ? '찾는 서번트가 없습니다.' : '아직 계약한 서번트가 없습니다.'), !list.length && small('소환에 응한 서번트가 여기에 모입니다. 이미 함께 있는 서번트는 직접 추가해 주세요.'))]));
        };
        fill();
        return { top: [h('h1', { tabIndex: -1 }, '서번트')], side: [list.length > 0 && search('cs_q', '이름, 클래스로 찾기', ui.q, q => { ui.q = q; fill(); })], body: box, main: ['직접 추가', () => go({ view: 'add', back: 'list' })], note: last && ['cs_rec_all', `최근 기록: ${eventLine(last)}`, { view: 'record', from: 'list' }], seal: masterOf(ui.master).id };
    },
    detail,
    add(st) {
        const m = masterOf(ui.master);
        return { back: 'list', top: [small('소환 없이 계약할 마스터'), h('h1', { tabIndex: -1 }, m.label)], side: [switcher()], body: h('section', { className: 'cs-add' }, head('추가할 서번트', h('b', { className: 'cs-now' }, ui.add.no ? nameKo(byNo.get(ui.add.no)) : '')), finder(ui.add, 'add')), main: ['목록에 추가', addDirect], seal: m.id };
    },
    gallery(st) {
        const c = contractOf(st, ui.no), s = byNo.get(ui.no), { pics } = prefs();
        if (!c) { ui.view = 'list'; return VIEWS.list(st); }
        const slot = asc => {
            const own = !!pics[picKey(c.no, asc)], src = picOf(c.no, asc);
            return h('button', { type: 'button', id: 'cs_slot_' + asc, className: 'cs-slot' + (asc === ascOf(c) ? ' is-on' : '') + (own ? '' : ' is-empty'), onclick: async () => { try { await loadTags(); } catch (e) { return say(e.message); } go({ view: 'paint', asc, text: null }); } },
                picture(s, src), h('b', {}, ASC_KO[asc]), small(job?.key === picKey(c.no, asc) ? '그리는 중' : made.has(picKey(c.no, asc)) ? '새 그림 확인' : own ? '그림 바꾸기' : src ? '앞 단계와 같음' : '그림 넣기'));
        };
        return { back: 'detail', top: [small('재림 단계별 그림'), h('h1', { tabIndex: -1 }, nameKo(s))], long: nameKo(s).length > 13, side: [button('cs_brush', '그림 설정', () => go({ view: 'brush', bk: 'gallery' }))], body: h('div', { className: 'cs-gallery' }, times(MAX_ASC + 1, slot), h('p', {}, '비워 둔 단계에는 앞 단계의 그림이 나옵니다.')), main: ['돌아가기', () => go({ view: 'detail' })], seal: c.master };
    },
    paint(st) {
        const c = contractOf(st, ui.no), s = byNo.get(ui.no), key = picKey(ui.no, ui.asc);
        if (!c || !tags) { ui.view = 'list'; return VIEWS.list(st); }
        const own = prefs().pics[key], got = made.get(key), busy = job?.key === key, text = ui.text ??= subject(c.no, ui.asc);
        const use = async () => { try { await keepPicture(c.no, ui.asc, got.blob); drop(key); go({ view: 'gallery' }); } catch (e) { say(`그림을 저장하지 못했습니다. (${e.message})`); } };
        const make = () => ui.text.trim() ? paintNow(c.no, ui.asc, ui.text.trim()) : say('그릴 내용을 적어 주세요.');
        const fig = picture(s, picOf(c.no, ui.asc));
        if (got) { fig.classList.add('has-pic'); fig.querySelector('.cs-icon, img')?.replaceWith(h('img', { src: got.url, alt: '새로 만든 그림' })); }
        return {
            back: 'gallery', long: nameKo(s).length > 13, top: [small(ASC_KO[ui.asc]), h('h1', { tabIndex: -1 }, nameKo(s))], side: [button('cs_brush', '그림 설정', () => go({ view: 'brush', bk: 'paint' }))],
            body: h('div', { className: 'cs-paint' }, h('div', { className: 'cs-stand' + (busy ? ' is-busy' : '') }, fig, busy && h('p', { role: 'status' }, '그리는 중')),
                h('section', {}, head('그릴 내용'), h('textarea', { id: 'cs_text', rows: 6, value: text, readOnly: busy, 'aria-label': '그릴 내용', oninput: x => { ui.text = x.target.value; } }),
                    h('p', { className: 'cs-dim' }, tags[c.no]?.[1].startsWith('~') ? `이름 태그가 없어 공식 그림의 생김새로 적었습니다.${tags[c.no][6]?.includes(Math.min(2, lookOf(ui.asc))) ? ' 이 단계의 노출 있는 옷은 적지 않았습니다.' : ''} 화풍은 그림 설정에 적은 것이 뒤에 붙습니다.` : knownTag(c.no) ? (!ui.asc ? '' : !tags[c.no][2 + lookOf(ui.asc)] ? '공식 그림이 앞 단계와 같습니다. ' : tags[c.no][2 + lookOf(ui.asc)].startsWith('?') ? '재림 태그가 단부루에 없어 이름에 단계를 붙였습니다. 옷이 달라지지 않으면 옷차림을 더 적어 주세요. ' : '') + '영어 태그로 적습니다. 화풍은 그림 설정에 적은 것이 뒤에 붙습니다.' : '확인된 태그가 없는 서번트라 닮지 않을 수 있습니다. 머리색과 옷차림을 영어 태그로 더 적어 주세요.'),
                    h('div', { className: 'cs-act' }, got && !busy && button('cs_again', '다시 만들기', make), !got && button('cs_file', '파일에서 고르기', () => choosePicture(c.no, ui.asc)),
                        got && button('cs_drop', '쓰지 않기', () => { drop(key); go({}); }), own && !got && button('cs_wipe', '그림 지우기', () => ask(`${ASC_KO[ui.asc]} 그림을 지울까요?`, KEEP, ['지우기', async () => { await forgetPicture(key); go({}); }]), 'cs-pill is-red')))),
            main: busy ? ['그만두기', () => job?.stop.abort()] : got ? ['이 그림 쓰기', use] : [own ? '새로 만들기' : '그림 만들기', make], seal: c.master,
        };
    },
    brush() {
        const o = brush(), field = (id, title, key, rows) => h('section', {}, head(title), h('textarea', { id, rows, value: o[key], 'aria-label': title, oninput: x => setBrush({ [key]: x.target.value }) }));
        return {
            back: ui.bk, top: [small('NovelAI로 만들기'), h('h1', { tabIndex: -1 }, '그림 설정')], side: [],
            body: h('div', { className: 'cs-brush' }, h('button', { type: 'button', role: 'switch', id: 'cs_auto', className: 'cs-toggle', 'aria-checked': String(o.auto), onclick: () => { setBrush({ auto: !o.auto }); go({}); } }, span('', '소환하거나 재림하면 저절로 만들기'), h('b', { 'aria-hidden': 'true' }, o.auto ? '켜짐' : '꺼짐'), h('i', {})),
                field('cs_style', '화풍 태그', 'style', 4), field('cs_negative', '넣지 않을 것', 'negative', 3),
                h('section', {}, head('모델', h('select', { id: 'cs_model', className: 'cs-pill', 'aria-label': '모델', onchange: x => setBrush({ model: x.target.value }) }, Object.entries(MODELS).map(([k, t]) => h('option', { value: k, selected: k === o.model }, t)))),
                    h('p', { className: 'cs-dim' }, 'SillyTavern에 저장한 NovelAI 키를 씁니다. 832×1216 크기로 한 장씩, 28스텝 안에서 만듭니다.'))),
            main: ['돌아가기', () => go({ view: ui.bk })], seal: masterOf(ui.master).id,
        };
    },
    record(st) {
        const one = ui.from === 'detail' ? ui.no : undefined, list = history(st, one), many = masters().length > 1;
        return {
            back: ui.from, top: [one !== undefined && small('함께한 기록'), h('h1', { tabIndex: -1 }, one === undefined ? '기록' : nameKo(byNo.get(one)))], long: one !== undefined && nameKo(byNo.get(one)).length > 13,
            side: [one !== undefined && button('cs_rec_all', '전체 기록 보기', () => go({ from: 'list' }))],
            body: list.length ? h('ol', { className: 'cs-log' }, list.map((e, i) => {
                const at = whereIs(e), s = byNo.get(e.no);
                return h('li', { className: 'is-' + e.t }, h('i', {}, e.no ? icon(s?.cls) : sealMark(masterOf(e.m), e.v)), span('cs-nm', h('b', {}, eventText(e)), small([one === undefined && e.no && nameKo(s), (many || !e.no) && labelOf(e.m), e.d && dayOf(e.d)].filter(Boolean).join(', '))),
                    at >= 0 && button('cs_log_' + i, `${at}번 메시지`, () => jump(at)));
            })) : h('div', { className: 'cs-none' }, h('p', {}, '아직 남은 기록이 없습니다.')),
            main: ['돌아가기', () => go({ view: ui.from })], seal: one === undefined ? masterOf(ui.master).id : contractOf(st, one)?.master ?? masterOf(ui.master).id,
        };
    },
    theme() {
        return { top: [h('h1', { tabIndex: -1 }, '테마')], side: [], body: h('div', { className: 'cs-themes' }, Object.entries(THEMES).map(([k, t]) => tile('cs_theme', k, k === theme, 'cs-choice', () => setTheme(k), span('cs-thumb is-' + k), span('cs-tx', h('b', {}, t), small(k === theme ? '지금 쓰는 테마' : '눌러서 바꾸기')))),
                h('button', { type: 'button', role: 'switch', id: 'cs_show_on', className: 'cs-toggle', 'aria-checked': String(prefs().show !== false), onclick: () => { prefs().show = prefs().show === false; ctx().saveSettingsDebounced(); go({}); } }, span('', '소환 연출 보기'), h('b', { 'aria-hidden': 'true' }, prefs().show === false ? '꺼짐' : '켜짐'), h('i', {}))),
            main: ['돌아가기', () => go({ view: ui.back })], seal: masterOf(ui.master).id };
    },
};

/** 소환 화면 자리에 대기 중이거나 방금 끝난 일을 보인다. */
function status(st) {
    const e = entryOf(st), o = st.pending ?? st.last;
    return {
        top: [small(labelOf(o.master)), h('h1', { tabIndex: -1 }, e.title)], side: [switcher()],
        body: h('div', { className: 'cs-status' }, h('div', { className: 'cs-stand' }, picture(e.s, e.s && picOf(e.s.no, ascOf(contractOf(st, e.s.no))), e.mark)),
            h('section', {}, h('p', { className: 'cs-note' }, e.note), h('dl', {}, e.rows.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
                !st.pending && h('div', { className: 'cs-act' }, o.no && button('cs_see', '서번트 보기', () => go({ view: 'detail', no: o.no })), WAYS[o.method] && button('cs_replay', '연출 다시 보기', () => showSummon(e.s, o.master, true)), e.undo && button('cs_undo', e.undo, undoLast)))),
        main: st.pending ? ['준비 취소', cancel] : ['새 소환', () => go({ compose: true })], seal: o.master,
    };
}

function row(c) {
    const s = byNo.get(c.no), a = ascOf(c);
    return h('button', { type: 'button', id: 'cs_row_' + c.no, className: 'cs-row', onclick: () => go({ view: 'detail', no: c.no }) }, icon(s?.cls), nameCell(s),
        span('cs-up', span('', '재림 ', h('b', {}, String(a))), h('span', { className: 'cs-pips', 'aria-hidden': 'true' }, times(MAX_ASC, i => h('i', { className: i < a ? 'is-on' : '' })))), span('cs-bd', '인연 ', h('b', {}, String(bondOf(c)))));
}

function detail(st) {
    const c = contractOf(st, ui.no), s = byNo.get(ui.no);
    if (!c) { ui.view = 'list'; return VIEWS.list(st); }
    const mine = st.pending?.no === c.no ? st.pending.method : '', a = ascOf(c), b = bondOf(c), e = episodeOf(st, c.no, masters()), known = knownOf(st, byNo, c.no), writing = ui.draft?.no === c.no;
    const step = (id, name, d) => h('button', { type: 'button', id, className: 'cs-knob', 'aria-label': `인연 1 ${name}`, disabled: b + d < 0 || b + d > MAX_BOND, onclick: () => change(x => editContract(x, c.no, { bond: bondOf(contractOf(x, c.no)) + d })) }, icon(d < 0 ? 'minus' : 'plus'));
    const [tale, ...acts] = !e ? [`${masters().find(m => m.name.includes('{{user}}'))?.label ?? '나'}의 서번트에게만 열립니다.`]
        : e.running ? [`${st.scene.ep}화가 진행 중입니다.`, button('cs_ep_stop', '중단', () => change(x => endEpisode(x, false))), button('cs_ep_end', '마치기', () => change(x => endEpisode(x, true, lastId())))]
        : e.done ? ['세 이야기를 모두 봤습니다.']
        : mine === 'episode' ? [`${e.n}화를 준비했습니다.`, button('cs_ep_cancel', '취소', cancel)]
        : !e.open ? [`${e.n}화는 ${ASC_KO[e.need.asc]}, 인연 ${e.need.bond}부터 열립니다.`]
        : st.scene ? [`${e.n}화가 열렸습니다. 다른 막간을 마치면 시작할 수 있습니다.`]
        : [`${e.n}화가 열렸습니다.`, button('cs_ep', `${e.n}화 준비`, () => startEpisode(c.no))];
    const area = writing && h('textarea', { id: 'cs_look', rows: 3, maxLength: 200, value: ui.draft.text, placeholder: '예: 외투를 벗고 은빛 갑옷만 걸쳤다.', 'aria-label': '지금 모습', oninput: x => { ui.draft.text = x.target.value; } });
    const out = button('cs_leave', '계약 해제', () => leave(c.no), 'cs-pill is-red'), top = theme === 'anniversary';
    return {
        back: 'list', long: nameKo(s).length > 13,
        top: [h('p', { className: 'cs-kind' }, icon(s?.cls), classKo(s), h('em', {}, `★${s?.r ?? 0}`)), h('h1', { tabIndex: -1 }, nameKo(s)), jaName(s)],
        side: top ? [span('cs-owner', '마스터 ', h('b', {}, labelOf(c.master))), out] : [],
        body: h('div', { className: 'cs-det' },
            h('div', { className: 'cs-stand' }, picture(s, picOf(c.no, a)), button('cs_pic', picOf(c.no, MAX_ASC) ? '그림 바꾸기' : '그림 넣기', () => go({ view: 'gallery' }))),
            h('section', { className: 'cs-asc' }, head('재림', h('p', { className: 'cs-num' }, h('b', {}, String(a)), small(`/ ${MAX_ASC}단계`))), h('ol', { className: 'cs-steps' }, times(MAX_ASC, i => h('li', { className: i < a - 1 ? 'is-done' : i === a - 1 ? 'is-done is-now' : '', 'aria-current': i === a - 1 ? 'step' : undefined }, h('i', {}), span('', i === MAX_ASC - 1 ? '최종' : `${i + 1}차`), i === a - 1 && small('지금'))))),
            h('section', { className: 'cs-bond' }, head('인연', h('p', { className: 'cs-num', role: 'status' }, h('b', {}, String(b)), small(`/ ${MAX_BOND}`))), h('div', { className: 'cs-track', style: `--n:${b}`, 'aria-hidden': 'true' }, times(MAX_BOND, i => h('i', { className: (i < b ? 'is-on' : '') + (i === b - 1 ? ' is-now' : '') }))), h('div', { className: 'cs-step' }, step('cs_bond_down', '내리기', -1), span('cs-mood', bondWord(b)), step('cs_bond_up', '올리기', 1))),
            h('section', { className: 'cs-ep' }, head('막간'), h('p', {}, tale), acts.length > 0 && h('div', { className: 'cs-act' }, acts)),
            h('section', { className: 'cs-look' }, head('지금 모습'), writing ? area : h('p', {}, c.look || h('span', { className: 'cs-dim' }, '바뀐 모습을 적어 두면 이후 장면에서도 기억합니다.')),
                h('div', { className: 'cs-act' }, writing ? [button('cs_look_no', '취소', () => go({ draft: null })), button('cs_look_ok', '저장', saveLook)]
                    : button('cs_look_edit', c.look ? '고치기' : '적기', () => { go({ draft: { no: c.no, text: c.look ?? '' } }); dialog.querySelector('#cs_look').focus(); }))),
            h('section', { className: 'cs-known' }, head('아는 사이'), h('p', {}, known.length ? known.map(nameKo).join(', ') : span('cs-dim', '계약한 서번트 중에는 없습니다.'))),
            h('section', { className: 'cs-rec' }, head('기록'), h('p', {}, eventText(history(st, c.no)[0])), h('div', { className: 'cs-act' }, button('cs_rec', '모두 보기', () => go({ view: 'record', from: 'detail' })))),
            !top && h('section', { className: 'cs-con' }, head('마스터'), h('p', {}, labelOf(c.master)), h('div', { className: 'cs-act' }, out))),
        main: a >= MAX_ASC ? ['최종 재림 완료', null] : mine === 'ascend' ? ['재림 준비 취소', cancel] : [`${ASC_KO[a + 1]} 준비`, () => ascend(c.no)], seal: c.master,
    };
}

/** 다른 화면에서 벌어지는 일을 한 줄로 알린다. */
function strips(st, v) {
    const bar = (id, text, patch) => h('div', { className: 'cs-strip' }, h('p', {}, text), patch && button(id, '보기', () => go(patch)));
    const e = (st.pending || st.last) && entryOf(st), out = [];
    if (ui.say) out.push(bar('', ui.say));
    if (st.scene && !(ui.view === 'detail' && ui.no === st.scene.no)) out.push(bar('cs_go_scene', `${nameKo(byNo.get(st.scene.no))}의 막간 ${st.scene.ep}화가 진행 중입니다.`, { view: 'detail', no: st.scene.no }));
    const who = e && masterOf((st.pending ?? st.last).master), other = e && who.id !== masterOf(ui.master).id, whose = other ? who.label + ': ' : '';
    if (e && (st.pending ? ui.view !== 'summon' || other : ui.view === 'summon' && (ui.compose || other))) out.push(bar('cs_go_entry', st.pending ? `${whose}${e.title}입니다.` : `${whose || '방금 한 일: '}${e.title}`, { view: 'summon', compose: false, master: who.id }));
    if (v.note) out.push(bar(...v.note));
    return out.length ? h('div', { className: 'cs-strips', role: 'status' }, out) : null;
}

function foot(st, v) {
    if (ui.ask) return h('footer', { className: 'cs-foot is-asking', role: 'alertdialog', 'aria-label': ui.ask.text }, h('p', {}, ui.ask.text), h('div', { className: 'cs-act' }, ui.ask.acts.map(([t, f], i) => button('cs_ask_' + i, t, f))));
    return h('footer', { className: 'cs-foot' }, theme === 'anniversary' && sealBox(st, v.seal), h('button', { type: 'button', id: 'cs_main', className: 'cs-main', disabled: !v.main[1], onclick: v.main[1] }, span('', v.main[0])));
}

/** 화면 전체를 다시 그린다. 같은 화면이면 스크롤과 초점을 지킨다. */
function draw() {
    if (!dialog?.open) return;
    const st = read(), v = VIEWS[ui.view](st), key = `${ui.view}/${ui.asc}/${ui.no}/${ui.method}/${theme}`, same = key === drawn;
    const focus = dialog.contains(document.activeElement) ? document.activeElement.id : '', marks = same ? [...dialog.querySelectorAll('#cs_body, .cs-found')].map(e => [e.id, e.scrollTop]) : [];
    const tab = (id, text, views, view) => h('button', { type: 'button', id, className: 'cs-tab' + (views.includes(ui.view) ? ' is-on' : ''), 'aria-current': views.includes(ui.view) ? 'page' : undefined, onclick: () => go({ view }) }, text);
    const n = st.contracts.filter(c => !c.left).length;
    const now = document.activeElement, caret = same && focus && now.matches('textarea, input[type=search]') ? [now.selectionStart, now.selectionEnd, now.scrollTop] : null;
    const old = dialog.querySelector('.cs-win'), win = h('div', { className: 'cs-win', 'data-view': ui.view },
        h('header', { className: 'cs-head' }, h('nav', {}, tab('cs_tab_summon', '소환', ['summon'], 'summon'), tab('cs_tab_list', `서번트 ${n}`, ['list', 'detail', 'add', 'gallery', 'record', 'paint', 'brush'], 'list')),
            h('div', { className: 'cs-tools' }, button('cs_tab_theme', '테마', () => go(ui.view === 'theme' ? { view: ui.back } : { view: 'theme', back: ui.view }), 'cs-tab' + (ui.view === 'theme' ? ' is-on' : '')), button('cs_close', '닫기', () => dialog.close(), 'cs-pill cs-close')), h('i', { className: 'cs-collar' })),
        h('div', { className: 'cs-top' }, v.back && h('button', { type: 'button', id: 'cs_back', className: 'cs-back', 'aria-label': '뒤로', onclick: () => go({ view: v.back }) }, icon('back')),
            h('div', { className: 'cs-ttl' + (v.long ? ' is-long' : '') }, v.top), h('div', { className: 'cs-side' }, v.side)),
        h('main', { className: 'cs-body', id: 'cs_body' }, strips(st, v), v.body), foot(st, v));
    old ? old.replaceWith(win) : dialog.prepend(win);   // 창 안에 떠 있는 소환 연출은 그대로 둔다
    drawn = key;
    for (const [id, y] of marks) { const e = document.getElementById(id); if (e) e.scrollTop = y; }
    if (!focus && same) return;
    const to = document.getElementById(focus) ?? dialog.querySelector('h1');
    to.focus({ preventScroll: true });
    if (caret && to.setSelectionRange) { to.setSelectionRange(caret[0], caret[1]); to.scrollTop = caret[2]; }
}

function addMenu() {
    const item = document.createElement('div');
    item.id = 'cs_menu';
    item.className = 'list-group-item flex-container flexGap5 interactable cs-hidden';
    item.tabIndex = 0;
    item.innerHTML = '<div class="fa-solid fa-khanda extensionsMenuExtensionButton"></div><span>칼데아 소환실</span>';
    item.onclick = open;
    document.getElementById('extensionsMenu')?.append(item);
}

jQuery(async () => {
    try {
        const r = await fetch(new URL('./servants.json', import.meta.url));
        if (!r.ok) throw new Error('HTTP ' + r.status);
        servants = await r.json();
    } catch (e) { return void toastr.error('서번트 목록을 읽지 못했습니다: ' + e.message, '칼데아 소환실'); }
    byNo = new Map(servants.map(s => [s.no, s]));
    build();
    addMenu();
    const { eventSource, eventTypes } = ctx();
    eventSource.on(eventTypes.CHAT_CHANGED, () => { ui = fresh(); endShow(); if (!isActive()) dialog.close(); sync(); draw(); });
    eventSource.on(eventTypes.MESSAGE_SENT, onMessageSent);
    eventSource.on(eventTypes.MESSAGE_DELETED, onMessageDeleted);
    sync();
});
