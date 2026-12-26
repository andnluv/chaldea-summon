// 소환 추첨과 프롬프트 생성. SillyTavern이나 화면에 의존하지 않는다.
export const CLASS = {
    saber: ['세이버', 'セイバー'], archer: ['아처', 'アーチャー'], lancer: ['랜서', 'ランサー'], rider: ['라이더', 'ライダー'],
    caster: ['캐스터', 'キャスター'], assassin: ['어새신', 'アサシン'], berserker: ['버서커', 'バーサーカー'],
    ruler: ['룰러', 'ルーラー'], avenger: ['어벤저', 'アヴェンジャー'], alterEgo: ['얼터에고', 'アルターエゴ'],
    moonCancer: ['문캔서', 'ムーンキャンサー'], foreigner: ['포리너', 'フォーリナー'], pretender: ['프리텐더', 'プリテンダー'],
};
export const REGULAR = Object.keys(CLASS).slice(0, 7);
const ORDER = { Lawful: '秩序', Neutral: '中立', Chaotic: '混沌' };
const MORAL = { Good: '善', Balanced: '中庸', Evil: '悪', Mad: '狂', Summer: '夏', Bride: '花嫁' };
const GENDER = { male: '男性', female: '女性' };

/** 카드에 설정이 없을 때 쓰는 마스터. name의 {{user}}는 페르소나 이름으로 바뀐다. */
export const DEFAULT_MASTERS = [
    { id: 'user', label: '나', name: '{{user}}' },
    { id: 'ritsuka', label: '후지마루', name: '藤丸立香' },
];
/** 후지마루는 성별을 고를 수 있다. 카드에 forms가 없으면 이것을 쓴다. */
const RITSUKA = [
    { id: 'male', label: '남성', note: '男性。黒髪、青い目。一人称は「俺」。' },
    { id: 'female', label: '여성', note: '女性。オレンジ色の髪を片側で結び、目は金色。一人称は「私」。' },
];

/** 카드에 직접 담은 그림만 받는다. 바깥 주소는 쓰지 않는다. */
const IMAGE = /^data:image\/(webp|png);base64,[A-Za-z0-9+/=]+$/;

/** 카드의 extensions.chaldea_summon.masters를 읽는다. 형식이 맞지 않는 항목은 버린다. */
export function readMasters(config) {
    const seen = new Set();
    const list = (Array.isArray(config?.masters) ? config.masters : []).filter(m => m && typeof m.id === 'string' && typeof m.name === 'string' && m.id && m.name && !seen.has(m.id) && seen.add(m.id));
    return (list.length ? list : DEFAULT_MASTERS).map(m => ({
        id: m.id, name: m.name, label: typeof m.label === 'string' && m.label ? m.label : m.name,
        align: Array.isArray(m.align) ? m.align : [], ties: m.ties && typeof m.ties === 'object' ? m.ties : {},
        ...sealOf(m), forms: readForms(m),
    }));
}
const sealOf = o => ({ seal: Array.isArray(o.seal) && o.seal.length === 3 && o.seal.every(x => IMAGE.test(x)) ? o.seal : null, sealColor: /^#[0-9a-f]{6}$/i.test(o.sealColor) ? o.sealColor : null });
/** 고를 수 있는 모습(성별 등). 하나뿐이면 고를 것이 없으므로 둘부터 쓴다. */
function readForms(m) {
    const seen = new Set(), list = Array.isArray(m.forms) ? m.forms : m.name === '藤丸立香' ? RITSUKA : [];
    const forms = list.filter(f => f && typeof f.id === 'string' && f.id && typeof f.label === 'string' && f.label && typeof f.note === 'string' && !seen.has(f.id) && seen.add(f.id)).slice(0, 6);
    return forms.length > 1 ? forms.map(f => ({ id: f.id, label: f.label, note: f.note, ...sealOf(f) })) : [];
}
/** 이 채팅에서 고른 모습. 고른 적이 없으면 맨 앞의 것 */
export const formOf = (st, m) => m.forms.find(f => f.id === st.forms?.[m.id]) ?? m.forms[0] ?? null;
/** 고른 모습을 AI에 알린다. 계약한 서번트가 없어도 필요하다. */
export function formPrompt(st, masters, user) {
    const rows = masters.map(m => [m, formOf(st, m)]).filter(([, f]) => f?.note);
    return rows.length ? ['[マスターの姿]', ...rows.map(([m, f]) => `- ${nameOf(m, user)}: ${f.note}`), '人物設定やこれまでの場面と違う場合も、地の文、台詞、呼び方をこれに合わせる。'].join('\n') : '';
}
const find = (masters, id) => masters.find(m => m.id === id) ?? masters[0];

export const label = s => s ? (s.ko ? `${s.ko} (${s.ja})` : s.ja) : '?';
const active = st => st.contracts.filter(c => !c.left);

/** 성향이 맞는 축마다 2배, 카드에 인연이 적힌 서번트는 다시 2배 */
export function weight(s, master) {
    const w = [0, 1].reduce((n, i) => master.align[i] && master.align[i] === s.al[i] ? n * 2 : n, 1);
    return master.ties[s.no] ? w * 2 : w;
}

/** 조건에 맞는 후보. 이미 계약 중인 서번트는 뺀다. */
export function candidates(list, st, o) {
    const taken = new Set(active(st).map(c => c.no));
    const free = list.filter(s => !taken.has(s.no));
    if (o.method === 'catalyst') return free.filter(s => s.no === Number(o.no));
    return free.filter(s => (o.fun || !s.fun) && (o.method === 'class' ? s.cls === o.cls : o.extra || REGULAR.includes(s.cls)));
}

export function draw(pool, master, rng = Math.random) {
    if (!pool.length) return null;
    const ws = pool.map(s => weight(s, master));
    let n = rng() * ws.reduce((a, b) => a + b, 0);
    return pool[ws.findIndex(w => (n -= w) < 0)] ?? pool.at(-1);
}

// ---------- 기록 ----------
const LOG_MAX = 500;
/** 있었던 일을 남긴다. t: summon|add|ascend|bond|episode|episode_end|seal|release, at: 메시지 번호(없으면 null), v: 단계나 방법 */
export function note(st, t, { no, m, at = null, v } = {}) {
    (st.log ??= []).push({ t, at, d: Date.now(), ...(no !== undefined && { no }), ...(m !== undefined && { m }), ...(v !== undefined && { v }) });
    if (st.log.length > LOG_MAX) st.log.splice(0, st.log.length - LOG_MAX);
}
/** 취소한 일을 기록에서도 지운다. */
function unnote(st, t, at, no) {
    const i = (st.log ?? []).findLastIndex(e => e.t === t && e.at === at && e.no === no);
    if (i >= 0) st.log.splice(i, 1);
}
/** 새것부터 늘어놓은 기록. 기록이 없던 때의 계약은 계약 목록에서 채운다. */
export function history(st, no) {
    const log = st.log ?? [], old = st.contracts.filter(c => !log.some(e => (e.t === 'summon' || e.t === 'add') && e.no === c.no && e.at === c.at)).map(c => ({ t: c.at == null ? 'add' : 'summon', at: c.at, no: c.no, m: c.master }));
    return [...old, ...log].filter(e => no === undefined || e.no === no).reverse();
}

// ---------- 재림과 인연 ----------
export const MAX_ASC = 4, MAX_BOND = 10;
/** 0 = 소환 당시, 4 = 최종 재림. 값이 없는 예전 기록은 0으로 본다. */
export const ascOf = c => c?.asc ?? 0;
export const bondOf = c => c?.bond ?? 0;
export const ASC_KO = ['재림 전', '1차 재림', '2차 재림', '3차 재림', '최종 재림'];
const ASC_JA = ['再臨前', '第一再臨', '第二再臨', '第三再臨', '最終再臨'];
const BOND_JA = [[10, '互いに最も深く信じ合う'], [8, '本心や弱さも預ける'], [6, '個人的な話や頼み事をする'], [4, '背中を預けられる'], [2, '仕事の相手として打ち解けてきた'], [1, '顔と人柄を知った程度']];
export const contractOf = (st, no) => st.contracts.find(c => c.no === Number(no) && !c.left);

/** 준비 중이거나 진행 중인 일을 그 서번트와 함께 정리한다. */
export function release(st, no, at = null) {
    const c = contractOf(st, no);
    if (!c) return false;
    c.left = true;
    note(st, 'release', { no: c.no, m: c.master, at });
    for (const k of ['pending', 'last', 'scene']) if (st[k]?.no === c.no) st[k] = null;
    return true;
}

/** 재림 준비. 다음 메시지에서 확정된다. 계약이 없거나 최종 재림이면 false */
export function prepareAscend(st, no) {
    const c = contractOf(st, no);
    if (!c || ascOf(c) >= MAX_ASC) return false;
    st.pending = { method: 'ascend', no: c.no, master: c.master };
    return true;
}

/** 인연 레벨과 지금 모습 메모를 고친다. */
export function editContract(st, no, { bond, look }) {
    const c = contractOf(st, no);
    if (!c) return false;
    if (bond !== undefined) { c.bond = Math.min(MAX_BOND, Math.max(0, Math.round(Number(bond)) || 0)); c.pt = 0; }
    if (look !== undefined) c.look = String(look).trim().slice(0, 200);
    return true;
}

// 인연 자동 상승: 그 서번트가 나온 답변 수가 차면 한 단계 오른다(0→1은 3번, 9→10은 45번).
const BOND_NEED = [3, 5, 8, 12, 16, 20, 25, 30, 35, 45];
const COMMON = new Set(['オルタ', 'リリィ', 'サンタ', 'キング', 'クイーン', '女王', '騎士', '妖精騎士', '魔女', '童子', '三世', 'ペンドラゴン', '펜드래곤', 'フォン', 'アインツベルン', '아인츠베른', '宮本', '미야모토', '織田', '오다', '미나모토노', 'プロトタイプ', 'ヒロイン', '얼터', '릴리', '산타', '여왕', '요정기사', '수수께끼의', '히로인', '마리', '프로토타입',
    ...Object.values(CLASS).flat()]);
const SCRIPT = /[ァ-ヶー]+|[一-龥々]+|[가-힣]+|[A-Za-z]+/g;
const BEFORE = { kana: '(?<![ァ-ヶー])', kanji: '(?<![一-龥々])', hangul: '(?<![가-힣])', latin: '(?<![A-Za-z])' };
const kind = w => /[ァ-ヶ]/.test(w) ? 'kana' : /[一-龥]/.test(w) ? 'kanji' : /[가-힣]/.test(w) ? 'hangul' : 'latin';

/** 글에서 그 서번트를 찾는 정규식. 이름 전체 대신 흔히 부르는 한 토막(アルトリア, 沖田)도 인정한다. */
export function namePattern(s) {
    const words = new Set();
    for (const full of [s.ja, s.ko]) for (const w of String(full ?? '').normalize('NFKC').replace(/[〔(].*$/, '').match(SCRIPT) ?? []) {
        const k = kind(w);
        if (COMMON.has(w) || w.length < (k === 'kana' ? 3 : 2)) continue;
        words.add(w);
        if (k === 'kanji' && w.length === 4) words.add(w.slice(0, 2)).add(w.slice(2));
    }
    if (!words.size) return s.ja ? new RegExp(s.ja.normalize('NFKC').replace(/〔.*$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : null;
    return new RegExp([...words].map(w => BEFORE[kind(w)] + w + (kind(w) === 'kana' ? '(?![ァ-ヶー])' : kind(w) === 'latin' ? '(?![A-Za-z])' : '')).join('|'));
}

/** 답변에 나온 계약 서번트의 인연을 쌓는다. 단계가 오른 계약을 돌려준다. */
export function growBonds(st, byNo, text, at = null) {
    const t = String(text).normalize('NFKC'), up = [];
    for (const c of active(st)) {
        if (bondOf(c) >= MAX_BOND || !namePattern(byNo.get(c.no) ?? {})?.test(t)) continue;
        c.pt = (c.pt ?? 0) + 1;
        if (c.pt >= BOND_NEED[bondOf(c)]) { c.bond = bondOf(c) + 1; c.pt = 0; up.push(c); note(st, 'bond', { no: c.no, m: c.master, at, v: c.bond }); }
    }
    return up;
}

// ---------- 막간의 이야기 ----------
/** 막간마다 필요한 재림 단계와 인연 레벨 */
export const EPISODES = [{ asc: 1, bond: 2 }, { asc: 2, bond: 5 }, { asc: 3, bond: 8 }];
const isUser = master => master.name.includes('{{user}}');

/** 다음 막간의 상태. 막간은 플레이어가 마스터인 서번트에게만 있다. */
export function episodeOf(st, no, masters) {
    const c = contractOf(st, no);
    if (!c || !isUser(find(masters, c.master))) return null;
    const n = c.ep ?? 0, need = EPISODES[n];
    return { n: n + 1, need, done: !need, open: !!need && ascOf(c) >= need.asc && bondOf(c) >= need.bond, running: st.scene?.no === c.no };
}
export function prepareEpisode(st, no, masters) {
    const e = episodeOf(st, no, masters);
    if (!e?.open || st.scene) return false;
    st.pending = { method: 'episode', no: Number(no), master: contractOf(st, no).master };
    return true;
}
/** 막간을 끝낸다. done이 false면 본 것으로 치지 않고 시작한 기록도 지운다. */
export function endEpisode(st, done = true, at = null) {
    const c = st.scene && contractOf(st, st.scene.no);
    if (c && done) { c.ep = (c.ep ?? 0) + 1; note(st, 'episode_end', { no: c.no, m: c.master, at, v: st.scene.ep }); }
    if (c && !done) unnote(st, 'episode', st.scene.at, c.no);
    const had = !!st.scene;
    st.scene = null;
    return had;
}

// ---------- 영주 ----------
export const MAX_SEALS = 3;
export const sealsOf = (st, id) => st.seals?.[id] ?? MAX_SEALS;
const setSeals = (st, id, n) => { (st.seals ??= {})[id] = Math.min(MAX_SEALS, Math.max(0, n)); };
export function prepareSeal(st, id) {
    if (!sealsOf(st, id)) return false;
    st.pending = { method: 'seal', master: id };
    return true;
}
export function recoverSeal(st, id) {
    if (sealsOf(st, id) >= MAX_SEALS) return false;
    setSeals(st, id, sealsOf(st, id) + 1);
    return true;
}

// ---------- 서번트끼리 아는 사이 ----------
/** 계약한 서번트 가운데 한쪽이라도 상대를 두고 하는 말이 있는 쌍. 서로 아는 쌍이 먼저, 최대 max쌍 */
export function knownPairs(st, byNo, max = 12) {
    const list = active(st).map(c => byNo.get(c.no)).filter(Boolean), out = [];
    list.forEach((a, i) => list.slice(i + 1).forEach(b => {
        const ab = a.kn?.includes(b.no), ba = b.kn?.includes(a.no);
        if (ab || ba) out.push({ from: ab ? a : b, to: ab ? b : a, both: !!(ab && ba) });
    }));
    return out.sort((x, y) => y.both - x.both).slice(0, max);
}

/** 상세 화면용: 이 서번트와 아는 사이인 계약 서번트 */
export const knownOf = (st, byNo, no) => active(st).map(c => byNo.get(c.no)).filter(s => s && s.no !== no && (s.kn?.includes(no) || byNo.get(no)?.kn?.includes(s.no)));

export const newState = () => ({ v: 1, pending: null, contracts: [], last: null });

/** 메시지를 보낼 때 준비해 둔 일을 확정한다. { method, s? }를 돌려주고, 할 수 없으면 null */
export function settle(st, list, masters, messageId, rng = Math.random) {
    const o = st.pending;
    if (o?.method === 'seal') {
        if (!sealsOf(st, o.master)) return null;
        setSeals(st, o.master, sealsOf(st, o.master) - 1);
        st.last = { method: 'seal', master: o.master, at: messageId };
        note(st, 'seal', { m: o.master, at: messageId, v: sealsOf(st, o.master) });
        st.pending = null;
        return { method: 'seal' };
    }
    if (o?.method === 'episode') {
        const e = episodeOf(st, o.no, masters);
        if (!e?.open || st.scene) return null;
        st.scene = { no: o.no, ep: e.n, at: messageId };
        note(st, 'episode', { no: o.no, m: o.master, at: messageId, v: e.n });
        st.pending = st.last = null;
        return { method: 'episode', s: list.find(x => x.no === o.no) };
    }
    const s = resolve(st, list, masters, messageId, rng);
    return s && { method: st.last.method, s };
}

/** 대기 중인 소환이나 재림을 확정한다. 후보가 없으면 null을 돌려주고 상태를 바꾸지 않는다. */
export function resolve(st, list, masters, messageId, rng = Math.random) {
    const o = st.pending;
    if (o?.method === 'ascend') {
        const c = contractOf(st, o.no), s = c && list.find(x => x.no === c.no);
        if (!s || ascOf(c) >= MAX_ASC) return null;
        st.last = { no: c.no, master: c.master, method: 'ascend', at: messageId, look: c.look ?? '' };
        c.asc = ascOf(c) + 1;
        note(st, 'ascend', { no: c.no, m: c.master, at: messageId, v: c.asc });
        c.look = '';   // 모습이 바뀌었으니 이전 메모는 비운다(취소하면 되돌림)
        st.pending = null;
        return s;
    }
    const s = o && draw(candidates(list, st, o), find(masters, o.master), rng);
    if (!s) return null;
    st.contracts.push({ no: s.no, master: o.master, at: messageId, left: false });
    st.last = { no: s.no, master: o.master, method: o.method, at: messageId };
    note(st, 'summon', { no: s.no, m: o.master, at: messageId, v: o.method });
    st.pending = null;
    return s;
}

export function undo(st) {
    if (!st.last) return false;
    unnote(st, st.last.method === 'seal' || st.last.method === 'ascend' ? st.last.method : 'summon', st.last.at, st.last.no);
    if (st.last.method === 'seal') {
        setSeals(st, st.last.master, sealsOf(st, st.last.master) + 1);
        st.last = null;
        return true;
    }
    if (st.last.method === 'ascend') {
        const c = contractOf(st, st.last.no);
        if (c) { c.asc = Math.max(0, ascOf(c) - 1); c.look = st.last.look; }
        st.last = null;
        return true;
    }
    const i = st.contracts.findLastIndex(c => c.no === st.last.no && c.at === st.last.at);
    if (i >= 0) st.contracts.splice(i, 1);
    st.last = null;
    return true;
}

const nameOf = (master, user) => master.name.replaceAll('{{user}}', user);

/** 명부 한 줄에 붙는 재림·인연·지금 모습. 값이 없으면 붙지 않는다. */
function growth(c) {
    const b = bondOf(c), out = [];
    if (ascOf(c)) out.push(`霊基: ${ASC_JA[ascOf(c)]}`);
    if (b) out.push(`絆Lv${b}（${BOND_JA.find(([n]) => b >= n)[1]}）`);
    if (c.look) out.push(`現在の姿: ${c.look}`);
    return out.map(x => '／' + x).join('');
}

function pairLine(st, byNo) {
    const pairs = knownPairs(st, byNo);
    return pairs.length ? ['面識や因縁がある、または相手を意識しているサーヴァント: ' + pairs.map(p => `${p.from.ja}${p.both ? '⇔' : '→'}${p.to.ja}`).join('、') + '。関係の中身は原作に従い、知らなければ作らない。'] : [];
}
/** 마스터가 둘 이상이면 누가 누구에게 명령할 수 있는지 밝힌다. */
function commandLine(rows, masters, user) {
    if (masters.length < 2) return [];
    const own = masters.map(m => [m, rows.filter(([c]) => find(masters, c.master) === m).map(([, s]) => s.ja)]).filter(([, s]) => s.length);
    return [`命令できる相手: ${own.map(([m, s]) => `${nameOf(m, user)}→${s.join('、')}`).join('／')}。サーヴァントに命令できるのは契約したマスターだけで、ほかのマスターは直接指示せず、契約したマスターに相談する。サーヴァントもほかのマスターの指示では動かず、自分のマスターの言葉を待つか自分で判断する。直前までの場面がこれと違っていても、ここに合わせる。`];
}
/** 쓴 적이 있는 마스터의 남은 획수만 알린다. */
function sealLine(st, masters, user) {
    const used = masters.filter(m => sealsOf(st, m.id) < MAX_SEALS);
    return used.length ? ['令呪の残り: ' + used.map(m => `${nameOf(m, user)} ${sealsOf(st, m.id)}画`).join('、')] : [];
}

export function rosterPrompt(st, byNo, masters, user) {
    const rows = active(st).map(c => [c, byNo.get(c.no)]).filter(([, s]) => s);
    if (!rows.length) return '';
    return ['[カルデアで契約中のサーヴァント]', ...rows.map(([c, s]) => `- ${s.ja}（${CLASS[s.cls][1]}）／マスター: ${nameOf(find(masters, c.master), user)}${growth(c)}`),
        ...commandLine(rows, masters, user),
        ...(rows.some(([c]) => bondOf(c)) ? ['絆Lvは0から10までの、そのサーヴァントとマスターの信頼の深さ。態度と距離感に少しずつ反映し、数値は本文に出さない。恋愛感情とは限らない。'] : []),
        ...pairLine(st, byNo), ...sealLine(st, masters, user),
        ...(masters.some(isUser) ? [`${user}はマスターであり、サーヴァントではない。`] : []),
        'カルデアにいる契約サーヴァントはこの一覧とマシュ、ダ・ヴィンチのみ。特異点や異聞帯で出会う現地の協力者は別に扱う。'].join('\n');
}

/** 이번 답변에 넣을 지시: 방금 확정된 일과 진행 중인 막간 */
export const eventPrompt = (...a) => [sealPrompt(...a), resultPrompt(...a), episodePrompt(...a)].filter(Boolean).join('\n\n');

function sealPrompt(st, byNo, masters, user) {
    if (st.last?.method !== 'seal') return '';
    const m = find(masters, st.last.master), who = nameOf(m, user);
    return ['[令呪の使用・確定]', `使用者: ${who}（マスター）／残り: ${sealsOf(st, m.id)}画`,
        `直前の入力で命じた相手と内容に従い、令呪の一画が消えて魔力が届き、命令や支援が効く様子を書く。カルデアの令呪は主に魔力の供給で、意思を完全に奪う強制力はない。${user}の返事や行動は書かない。`].join('\n');
}

function episodePrompt(st, byNo, masters, user) {
    const s = st.scene && byNo.get(st.scene.no), c = s && contractOf(st, s.no);
    if (!c) return '';
    return ['[幕間の物語・進行中]', `${s.ja}（${CLASS[s.cls][1]}）の個人の物語、第${st.scene.ep}話（全${EPISODES.length}話）。マスターの${user}が立ち会う。`,
        [`${s.ja}の日常の一面や小さな頼み事を扱い、人柄が見える話にする。`, `${s.ja}の過去や逸話に触れ、心残りに向き合う話にする。`, `${s.ja}が抱え続けた願いに一つの答えを出す話にする。`][st.scene.ep - 1],
        `直前の流れから続けて一場面ずつ進め、一度の返答で結末まで書かない。${user}の選択で展開を変える。本編の大きな出来事は動かさない。${user}の返事や行動は書かない。`].join('\n');
}

export function resultPrompt(st, byNo, masters, user) {
    const s = st.last && byNo.get(st.last.no);
    if (!s) return '';
    const master = find(masters, st.last.master), who = nameOf(master, user), tie = master.ties[s.no];
    if (st.last.method === 'ascend') {
        const n = ascOf(contractOf(st, s.no));
        return ['[霊基再臨の結果・確定]', `マスター: ${who}／サーヴァント: ${s.ja}（${CLASS[s.cls][1]}）／${ASC_JA[n - 1]}から${ASC_JA[n]}へ`,
            `直前の入力に続けて、霊基が組み直される様子、再臨後の姿、${s.ja}の最初の台詞までを書く。原作でこの段階の姿がはっきりしていればそれに合わせ、確かでなければ衣装や装備の小さな変化にとどめる。人格と記憶は変わらない。${user}の返事や行動は書かない。`].join('\n');
    }
    const how = { none: '触媒なし（縁による召喚）', class: `${CLASS[s.cls][1]}クラスを指定`, catalyst: '触媒を使用' }[st.last.method];
    const al = [ORDER[s.al[0]], MORAL[s.al[1]]].filter(Boolean).join('・');
    const lines = ['[英霊召喚の結果・確定]', `召喚者: ${who}／方法: ${how}`,
        `応じたサーヴァント: ${s.ja}／クラス: ${CLASS[s.cls][1]}${GENDER[s.g] ? '／性別: ' + GENDER[s.g] : ''}${al ? '／属性: ' + al : ''}`];
    if (s.st) lines.push('パラメータ: ' + ['筋力', '耐久', '敏捷', '魔力', '幸運', '宝具'].map((k, i) => k + s.st[i]).join(' '));
    if (s.np) lines.push(`宝具: ${s.np[0]}${s.np[1] ? `（${s.np[1]}）` : ''}${s.np[2] ? ` ランク${s.np[2]}` : ''}`);
    if (tie) lines.push('縁: ' + String(tie).replaceAll('{{user}}', user));
    lines.push(`直前の入力に続けて、召喚陣の反応、現界、${s.ja}の最初の台詞までを書く。別のサーヴァントに変えない。${user}の返事や行動は書かない。パラメータの数値は本文に出さない。`);
    return lines.join('\n');
}
