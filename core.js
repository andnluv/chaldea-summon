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

/** 카드의 extensions.chaldea_summon.masters를 읽는다. 형식이 맞지 않는 항목은 버린다. */
export function readMasters(config) {
    const seen = new Set();
    const list = (Array.isArray(config?.masters) ? config.masters : []).filter(m => m && typeof m.id === 'string' && typeof m.name === 'string' && m.id && m.name && !seen.has(m.id) && seen.add(m.id));
    return (list.length ? list : DEFAULT_MASTERS).map(m => ({
        id: m.id, name: m.name, label: typeof m.label === 'string' && m.label ? m.label : m.name,
        align: Array.isArray(m.align) ? m.align : [], ties: m.ties && typeof m.ties === 'object' ? m.ties : {},
    }));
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

export const newState = () => ({ v: 1, pending: null, contracts: [], last: null });

/** 대기 중인 소환을 확정한다. 후보가 없으면 null을 돌려주고 상태를 바꾸지 않는다. */
export function resolve(st, list, masters, messageId, rng = Math.random) {
    const o = st.pending;
    const s = o && draw(candidates(list, st, o), find(masters, o.master), rng);
    if (!s) return null;
    st.contracts.push({ no: s.no, master: o.master, at: messageId, left: false });
    st.last = { no: s.no, master: o.master, method: o.method, at: messageId };
    st.pending = null;
    return s;
}

export function undo(st) {
    if (!st.last) return false;
    const i = st.contracts.findLastIndex(c => c.no === st.last.no && c.at === st.last.at);
    if (i >= 0) st.contracts.splice(i, 1);
    st.last = null;
    return true;
}

const nameOf = (master, user) => master.name.replaceAll('{{user}}', user);

export function rosterPrompt(st, byNo, masters, user) {
    const rows = active(st).map(c => [c, byNo.get(c.no)]).filter(([, s]) => s);
    if (!rows.length) return '';
    return ['[カルデアで契約中のサーヴァント]', ...rows.map(([c, s]) => `- ${s.ja}（${CLASS[s.cls][1]}）／マスター: ${nameOf(find(masters, c.master), user)}`),
        'カルデアにいる契約サーヴァントはこの一覧とマシュ、ダ・ヴィンチのみ。特異点や異聞帯で出会う現地の協力者は別に扱う。'].join('\n');
}

export function resultPrompt(st, byNo, masters, user) {
    const s = st.last && byNo.get(st.last.no);
    if (!s) return '';
    const master = find(masters, st.last.master), who = nameOf(master, user), tie = master.ties[s.no];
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
