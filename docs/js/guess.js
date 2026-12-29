// 前に家計簿から取り込んで未分類になっている記録に、種類を付けるときの案。家計簿でのカテゴリの名前（cat）から決める
import { levyIn } from './service.js';

const norm = (s) => s.normalize('NFKC');
const RULES = [
  ['inspect', /車検/],
  ['check', /点検/],
  // 「整備・修理」のようにまとめたカテゴリの名前や、修理用の道具は除く
  ['repair', /パンク(?!防止)|板金|(?<!整備[・/と]?|メンテナンス[・/と]?)修理(?![・/と]?(整備|メンテ|キット|工具|用品))/],
  ['oil', /(?<!ブレーキ|フォーク|ギア|ギヤ|ミッション|チェーン)オイル(?!ヒーター|ジョッキ|パン)/],
  ['tire', /タイヤ/],
  ['wash', /洗車/],
  ['parts', /ワイパー|バッテリー|電池|パッド|プラグ|フィルター|エレメント|チェーン|ベルト|電球|バルブ|クーラント|冷却水|ブレーキ|フォークオイル|ギ[アヤ]オイル|ミッションオイル/],
];
const BODY = /車両本体|本体(代|価格|購入)|^本体$|車[両体](代|価格|購入)|^(自動車|車|バイク)(の)?(購入(代金?|費用?)?|代金?)$/;
// 案がなければ空
export function suggest(cat) {
  const names = cat.split(' › ').map(norm),
    all = names.join(' '),
    is = (re) => names.some((n) => re.test(n));
  if (is(BODY)) return 'body';
  if (/購入/.test(all)) return names.some(levyIn) ? 'cartax' : /保険/.test(all) ? 'insure' : /登録|車庫証明|リサイクル/.test(all) ? 'body' : '';
  if (names.some(levyIn)) return 'cartax';
  const own = names.map((n) => RULES.find(([, re]) => re.test(n))?.[0]).find(Boolean);
  if (own) return own;
  if (/保険/.test(all)) return 'insure';
  if (is(/免許|教習|講習/)) return 'license';
  if (is(/駐車|駐輪/)) return 'park';
  if (is(/高速(料金|代|道路)|有料道路|通行料|ETC/i)) return 'toll';
  if (/工具|用品|部品/.test(all)) return 'goods';
  return is(/^税金?$/) ? 'cartax' : '';
}
// どの税金か。カテゴリ、品目、メモの順に読み、分からなければ「ほかの税金」にする
export const levyFor = (r) => levyIn(norm(`${r.cat} ${r.title}`)) || levyIn(norm(r.memo)) || 'other';
