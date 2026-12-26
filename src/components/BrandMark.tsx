import { memo, useId } from 'react';
import art from './brand-mark.svg?raw';

/** app 裡的小標誌。原始款是 brand-mark.svg，裡面的 $ 換成每個標誌自己的編號，漸層才不會互相搶；
 *  醫療姬款是角色去背圖，在 index.css 指定。動畫也在 index.css，由 motion.ts 的 playMark 播放。
 *  memo：React 每次重畫都會重填 innerHTML，動到一半會被打斷 */
export default memo(function BrandMark({ mascot, className = '' }: { mascot: boolean; className?: string }) {
  const id = useId();
  return <span aria-hidden="true" className={`brand-mark ${mascot ? 'mascot' : ''} ${className}`} dangerouslySetInnerHTML={{ __html: mascot ? '' : art.replaceAll('$', id) }} />;
});
