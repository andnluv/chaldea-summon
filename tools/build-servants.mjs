// 서번트 목록 갱신용. 사용: node tools/build-servants.mjs <nice_servant_lore.json 또는 nice_servant.json> <KR basic_servant.json>
// 원본: https://api.atlasacademy.io/export/JP/nice_servant_lore.json , https://api.atlasacademy.io/export/KR/basic_servant.json
import fs from 'node:fs';
const [, , jpPath, krPath] = process.argv;
const jp = JSON.parse(fs.readFileSync(jpPath, 'utf8'));
const ko = new Map(JSON.parse(fs.readFileSync(krPath, 'utf8')).map(s => [s.id, s.name]));
const CLASSES = ['saber', 'archer', 'lancer', 'rider', 'caster', 'assassin', 'berserker', 'ruler', 'avenger', 'alterEgo', 'moonCancer', 'foreigner', 'pretender'];
// 칼데아 직원이거나 정체가 이야기의 비밀인 인물은 소환 대상에서 뺀다.
const STAFF = /^(マシュ・キリエライト|ソロモン|レオナルド・ダ・ヴィンチ|Ｕ－オルガマリー)$/;
const picked = jp.filter(s => s.type === 'normal' && s.collectionNo > 0 && CLASSES.includes(s.className) && !STAFF.test(s.name));
const noOf = new Map(picked.map(s => [s.id, s.collectionNo]));
const baseName = new Map(jp.map(s => [s.id, s.name.replace(/[〔・].*$/, '')]));
const isClose = ids => new Set((ids ?? []).map(id => baseName.get(id))).size <= 7;   // 같은 인물의 다른 모습은 한 명으로 센다
/** 마이룸 대사의 조건에 나오는 다른 서번트 = 그 상대를 두고 하는 말이 있다(대사 자체는 담지 않고, '왕이라면 누구나' 같은 넓은 조건은 뺀다). lore 파일이 있어야 채워진다. */
const knows = s => [...new Set((s.profile?.voices ?? []).flatMap(g => g.voiceLines ?? []).flatMap(v => v.conds ?? [])
    .flatMap(c => c.condType === 'svtGet' ? [c.value] : c.condType === 'svtGroup' && isClose(c.valueList) ? c.valueList : []).map(id => noOf.get(id)).filter(n => n && n !== s.collectionNo))].sort((a, b) => a - b);
const out = picked.map(s => {
    const t = s.traits.map(x => x.name);
    const np = s.noblePhantasms.at(-1);
    const st = s.profile?.stats;
    return {
        no: s.collectionNo, ja: s.name, ko: ko.get(s.id) ?? null, cls: s.className, r: s.rarity, g: s.gender,
        al: [['Lawful', 'Neutral', 'Chaotic'].find(a => t.includes('alignment' + a)) ?? null, ['Good', 'Balanced', 'Evil', 'Mad', 'Summer', 'Bride'].find(a => t.includes('alignment' + a)) ?? null],
        fun: t.includes('summerModeServant') || t.includes('alignmentSummer') || /サンタ|ハロウィン|水着/.test(s.name),
        st: st ? ['strength', 'endurance', 'agility', 'magic', 'luck', 'np'].map(k => st[k] ?? '-') : null,
        np: np ? [np.name, np.ruby && np.ruby !== '-' ? np.ruby : '', np.rank, np.type] : null,
        kn: knows(s),
    };
}).sort((a, b) => a.no - b.no);
fs.writeFileSync(new URL('../servants.json', import.meta.url), '[\n' + out.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
console.log(out.length, '기 /', out.filter(s => s.ko).length, '한글명 /', out.filter(s => s.st).length, '패러미터');
