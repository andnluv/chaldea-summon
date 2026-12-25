// 그림 생성에 쓸 태그 목록(tags.json) 갱신용. 사용: node tools/build-tags.mjs <danbooru.csv> <JP basic_servant_lang_en.json>
// 원본: https://raw.githubusercontent.com/DominikDoom/a1111-sd-webui-tagcomplete/main/tags/danbooru.csv , https://api.atlasacademy.io/export/JP/basic_servant_lang_en.json
// 결과: { 도감 번호: [인원, 인물 태그, 재림 전 모습, 1~2차 모습, 3차 모습, 최종 모습] }. 재림 태그가 목록에 없으면 이름에 단계를 붙이고 앞에 ?를 적는다. 공식 그림이 앞 단계와 같은 단계는 지어내지 않고 null로 둔다. 이름으로 짐작했을 뿐 확인된 태그가 없으면 인물 태그 앞에 ?를 붙인다.
// 확인된 태그가 없는 서번트는 tools/looks.json에 공식 그림을 보고 적은 생김새를 쓴다(인물 태그 앞에 ~). 일곱째 칸은 어린아이로 보여 노출 있는 옷을 적지 않은 단계다.
import fs from 'node:fs';
const root = new URL('../', import.meta.url), [, , csvPath, enPath] = process.argv;
const servants = JSON.parse(fs.readFileSync(new URL('servants.json', root), 'utf8'));
const basics = JSON.parse(fs.readFileSync(enPath, 'utf8'));
/** 공식 그림이 재림 전과 최종 두 장뿐인 서번트: 이벤트로 얻는 서번트와 그림을 비교해 확인한 세 기 */
const TWO = new Set([315, 424, 425, ...basics.filter(s => s.type === 'normal' && s.flags?.includes('ignoreCombineLimitSpecial')).map(s => s.collectionNo)]);
const en = new Map(basics.filter(s => s.type === 'normal').map(s => [s.collectionNo, s.name]));

// 이름만으로는 다른 모습과 헷갈리거나 표기가 다른 서번트. 둘 이상이면 쉼표로 잇고 맨 앞에 인원을 적는다.
const FIX = {
    3: 'saber_alter', 4: 'saber_lily', 11: 'archer', 14: 'atalanta', 17: 'cu_chulainn_(fate/stay_night)', 18: 'elizabeth_bathory_(fate/extra_ccc)', 20: 'cu_chulainn_(fate/prototype)', 21: 'leonidas', 23: 'medusa_(rider)', 32: 'gilles_de_rais_(caster)', 37: 'lord_el-melloi_ii', 38: 'cu_chulainn_(caster)',
    48: 'berserker_(fate/zero)', 49: 'lu_bu', 52: 'vlad_iii_(fate/apocrypha)', 61: 'elizabeth_bathory_(halloween_caster)', 60: '1girl,artemis,orion_(bear)', 64: 'hector', 66: '2girls,anne_bonny,mary_read', 70: 'scathach', 71: 'diarmuid_ua_duibhne_(lancer)', 72: 'fergus_mac_roich', 73: 'santa_alter', 75: 'jack_the_ripper_(fate/apocrypha)', 79: 'paracelsus', 81: 'jekyll_and_hyde', 82: "frankenstein's_monster", 88: 'brynhildr',
    91: 'ryougi_shiki', 92: 'ryougi_shiki', 96: 'edmond_dantes', 98: 'cu_chulainn_alter', 99: 'medb', 102: 'li_shuwen_(young)', 106: "jeanne_d'arc_alter_(avenger)", 107: 'angra_mainyu', 109: 'emiya_kiritsugu_(assassin)', 110: 'female_assassin_(fate/zero)', 111: 'irisviel_von_einzbern_(caster)', 113: 'xuangzang_sanzang', 115: 'sakata_kintoki_(rider)', 117: 'fuuma_kotarou', 119: 'artoria_pendragon_(lancer)', 124: 'hassan_of_serenity',
    131: '2girls,anne_bonny_(swimsuit_archer),mary_read_(swimsuit_archer)', 133: 'scathach_(swimsuit_assassin)', 136: 'illyasviel_von_einzbern', 137: 'chloe_von_einzbern', 138: 'elizabeth_bathory_(brave)', 145: 'gilgamesh_(caster)', 146: 'medusa_(lancer)', 148: 'jaguarman', 154: 'king_hassan', 157: 'emiya_alter', 158: '1boy,hessian,lobo', 160: 'arthur_pendragon', 161: 'hijikata_toshizou', 167: 'sessyoin_kiara', 176: "frankenstein's_monster_(swimsuit_saber)", 179: 'artoria_pendragon_(alter_swimsuit_rider)', 183: 'parvati', 187: 'yagyuu_munenori', 188: 'katou_danzou', 197: 'altera_the_santa',
    200: 'asagami_fujino', 202: 'atalanta_alter', 210: 'okada_izou', 212: 'napoleon_bonaparte', 215: 'scathach_skadi', 219: "jeanne_d'arc_alter_(swimsuit_berserker)", 220: 'bb_(swimsuit_mooncancer)', 221: 'medb_(swimsuit_saber)', 225: 'shuten_douji_(halloween_caster)', 234: 'beni-enma', 235: 'li_shuwen_(old)', 236: 'miyu_edelfelt_(magical_girl)', 241: 'reines_el-melloi_archisorte', 244: 'ganesha', 245: 'lakshmibai', 248: 'ashwatthama', 250: 'oda_nobunaga_(maou_avenger)', 266: 'meltryllis_(swimsuit_lancer)', 270: 'astolfo_(saber)', 278: '1boy 1girl,castor,pollux', 282: 'kijo_kouyou', 283: 'utsumi_erice_(lancer)', 285: 'sessyoin_kiara_(swimsuit_mooncancer)', 286: 'illyasviel_von_einzbern_(swimsuit_archer)', 287: 'brynhildr_(swimsuit_berserker)', 293: 'saitou_hajime',
    304: 'kiichi_hougen', 305: 'caren_hortensia_(amor_caren)', 309: 'morgan_le_fay', 314: 'koyanskaya', 317: 'okita_souji_alter_(swimsuit_saber)', 318: 'anastasia_(swimsuit_archer)', 326: 'elizabeth_bathory_(cinderella)', 329: 'sakamoto_ryouma_(lancer)', 334: 'koyanskaya_(lostbelt_beast:iv)', 335: 'hephaestion', 336: 'manannan_mac_lir', 337: '2girls,trung_trac,trung_nhi', 342: 'constantine_xi', 346: 'james_moriarty_(ruler)', 351: 'arcueid_brunestud_(mooncancer)', 356: 'utsumi_erice_(swimsuit_avenger)', 357: 'scathach_skadi_(swimsuit_ruler)', 359: 'thrud_(swimsuit_assassin)', 367: 'kumonryuu_eliza', 369: 'kotomine_kirei', 373: 'kukulkan', 374: 'pope_joan', 384: 'medusa_(saber)', 385: 'aesc', 388: 'chloe_von_einzbern_(swimsuit_avenger)', 389: 'cnoc_na_riabh_(swimsuit_foreigner)',
    390: 'melusine_(swimsuit_ruler)', 391: 'barghest_(swimsuit_archer)', 392: 'baobhan_sith_(swimsuit_pretender)', 394: 'ptolemy', 397: 'takeda_shingen', 403: 'ushi_gozen_(avenger)', 413: 'aozaki_aoko', 414: 'shizuki_soujuurou', 415: 'kuonji_alice', 418: 'c.i.e.l', 422: 'tenochtitlan_(swimsuit_mooncancer)', 428: 'van_gogh', 431: 'phantas-moon', 452: 'noah', 457: 'elizabeth_bathory', 475: 'beni-enma_alter', 483: 'tamamo_aria', 484: '2girls,himiko,iyo', 487: 'sen_no_rikyu', 489: 'amakusa_shirou',
};
/** 재림 태그의 이름이 인물 태그와 다른 서번트. 배열이면 재림 전부터 차례로 그대로 쓴다. */
const STAGE = {   // 385의 두 태그는 목록에 재림 단계의 별칭으로 적혀 있다
    2: 'saber_(fate)', 17: 'cu_chulainn_(fate)', 60: 'artemis_(fate)', 62: 'tamamo_no_mae_(fate)', 296: 'captain_nemo_(fate)', 314: 'koyanskaya_(assassin)_(fate)', 334: 'koyanskaya_(foreigner)_(fate)',
    351: [null, 'arcueid_brunestud_(mooncancer)', 'archetype_earth_(third_ascension)', null], 385: ['aesc_(rain_witch)_(fate)', 'aesc_(savior)_(fate)', null, null],
};
/** 자료에 성별이 없는 서번트의 인원 태그 */
const WHO = { 94: '1boy', 250: '1girl', 270: '1boy', 279: '1girl', 280: '1boy', 297: '1boy', 303: '1girl', 304: '1girl', 317: '1girl', 322: '1girl', 380: '1boy', 402: '1boy', 442: '1boy' };
const tags = new Map(), rest = [];
for (const line of fs.readFileSync(csvPath, 'utf8').split('\n')) {
    const m = line.match(/^("?)(.+?)\1,(\d+),(\d+),(.*)$/);
    if (m?.[3] !== '4') continue;
    tags.set(m[2], Number(m[4]));
    if (/\(fate/.test(m[2]) && !/_ascension\)|cosplay/.test(m[2])) rest.push([m[2], Number(m[4]), m[5].replace(/^"|"$/g, '').split(',').filter(Boolean)]);
}
const norm = t => t.toLowerCase().replace(/altria/g, 'artoria').replace(/[’'`.,:!?=\-_()[\]/]/g, ' ').split(/\s+/).filter(w => w && !['fate', 'grand', 'order', 'all'].includes(w)).sort().join(' ');
const index = new Map();
for (const [name, count, aliases] of rest) for (const k of [name, ...aliases]) { const q = norm(k); if (q && !(index.get(q)?.[1] >= count)) index.set(q, [name, count]); }
const known = t => [t + '_(fate)', t].find(x => tags.has(x));
/** 이름과 클래스로 찾는다. 수영복 같은 다른 모습은 그 모습의 태그를 먼저 본다. */
function guess(s, name) {
    const cls = s.cls.replace(/[A-Z]/g, c => ' ' + c.toLowerCase()), [, bare, form] = name.match(/^(.*?)\s*\(([^)]*)\)$/) ?? [];
    const list = bare ? [name, `${bare} ${form} ${cls}`, `${bare} swimsuit ${cls}`] : s.fun ? [`${name} swimsuit ${cls}`, `${name} ${cls}`, name] : [name, `${name} ${cls}`];
    return list.map(x => index.get(norm(x))?.[0]).find(Boolean);
}
/** 재림 단계별 태그: 이름과 (fate) 사이에 단계가 들어간다. */
function stages(tag) {
    if (Array.isArray(tag)) { for (const t of tag) if (t && !tags.has(t)) throw new Error('태그 없음: ' + t); return tag; }
    const make = w => tag.endsWith('_(fate)') ? tag.replace(/_\(fate\)$/, `_(${w}_ascension)_(fate)`) : `${tag}_(${w}_ascension)`, has = w => tags.has(make(w)) ? make(w) : null;
    return [has('first'), has('second'), has('third'), has('final')];
}
/** 여럿이 한 기인 서번트는 모두에게 그 단계의 태그가 있을 때만 쓴다. */
const together = list => list.map(stages).reduce((a, b) => a.map((x, i) => x && b[i] ? `${x}, ${b[i]}` : null));
const say = t => t?.replaceAll('_', ' ') ?? null, out = {}, unknown = [];
for (const s of servants) {
    const who = { male: '1boy', female: '1girl' }[s.g] ?? WHO[s.no] ?? '1other', fix = (FIX[s.no] ?? (/^岸波白野/.test(s.ja) ? `kishinami_hakuno_(${s.g})_(mooncancer)` : undefined))?.split(','), many = fix?.length > 1;
    if (many) { const names = fix.slice(1).map(known); if (names.some(x => !x)) throw new Error('태그 없음: ' + FIX[s.no]); out[s.no] = [fix[0].replace(' ', ', '), names.map(say).join(', '), ...(STAGE[s.no] ? stages(STAGE[s.no]) : together(names)).map(say)]; continue; }
    const tag = fix ? known(fix[0]) : guess(s, en.get(s.no) ?? '');
    if (fix && !tag) throw new Error('태그 없음: ' + fix[0]);
    if (!tag) unknown.push(`${s.no} ${en.get(s.no)}`);
    out[s.no] = tag ? [who, say(tag), ...stages(STAGE[s.no] ?? tag).map(say)] : [who, '?' + (en.get(s.no) ?? s.ja).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), null, null, null, null];
}
// 수영복 같은 다른 모습인데 원래 모습의 태그밖에 없으면 옷이 다르게 나오므로 확인되지 않은 것으로 둔다.
const first = new Map();
for (const s of servants) {
    const [who, tag] = out[s.no];
    if ((s.fun || s.no === 428) && first.has(tag) && !tag.startsWith('?')) { out[s.no] = [who, '?' + tag, null, null, null, null]; unknown.push(`${s.no} ${en.get(s.no)}`); }
    else first.set(tag, s.no);
}
// 목록에 재림 태그가 없는 단계를 채운다.
const WORDS = ['first', 'second', 'third', 'final'];
for (const s of servants) {
    const v = out[s.no], base = typeof STAGE[s.no] === 'string' ? say(STAGE[s.no]) : v[1].replace(/^\?/, '');
    const make = w => '?' + base.split(', ').map(t => t.endsWith(' (fate)') ? t.replace(/\(fate\)$/, `(${w} ascension) (fate)`) : `${t} (${w} ascension)`).join(', ');
    for (const i of TWO.has(s.no) ? [3] : [1, 2, 3]) v[2 + i] ??= make(WORDS[i]);
}
const looks = JSON.parse(fs.readFileSync(new URL('tools/looks.json', root), 'utf8'));
for (const [no, [who, common, look, omit]] of Object.entries(looks)) if (out[no]?.[1].startsWith('?')) { out[no] = [who, '~' + common, ...look, null, ...(omit ? [omit] : [])]; unknown.splice(unknown.findIndex(x => x.startsWith(no + ' ')), 1); }
fs.writeFileSync(new URL('tags.json', root), '{\n' + Object.entries(out).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(',\n') + '\n}\n');
console.log(Object.keys(out).length, '기 /', Object.values(out).filter(v => v.slice(2, 6).some(t => t && !t.startsWith('?') && !v[1].startsWith('~'))).length, '기는 단계 태그 있음 / 태그 없음', unknown.length, unknown.join(', '));
