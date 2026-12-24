/** 去背的簡化標誌，給 app 裡的小圖示用；彩色圖示縮小後像貼上去的，深色模式還會露出一塊淺色底。 */
export default function BrandMark({ mascot, className }: { mascot: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {mascot ? (
        <>
          <path d="M5.7 19.4C3.8 19 3 17.9 3 16c0-1.4.3-2.3.3-4.2C3.3 6.9 7 3.7 12 3.7s8.7 3.2 8.7 8.1c0 1.9.3 2.8.3 4.2 0 1.9-.8 3-2.7 3.4"/>
          <path d="M6.2 13v2.4c0 3.2 2.5 5.2 5.8 5.2s5.8-2 5.8-5.2V13"/>
          <path d="M12 3.7c-.5-1-.2-1.9 1-2.3"/>
          <path d="M3.7 9.4C6.2 8.2 9 7.6 12 7.6s5.8.6 8.3 1.8l.2 2.6c-1.6 1-3.3 1.4-5 1.2-1.5-.2-2.2-1.2-3.5-1.2s-2 1-3.5 1.2c-1.7.2-3.4-.2-5-1.2Z" fill="currentColor" fillOpacity=".28"/>
          <path d="M8.8 16.6h1.5M13.7 16.6h1.5"/>
        </>
      ) : (
        <>
          <path d="M20.6 14.6A9.2 9.2 0 1 1 10.2 3.1a7.4 7.4 0 0 0 10.4 11.5Z" fill="currentColor" fillOpacity=".22"/>
          <path d="m13.6 8.8 1.9 1.9 3.7-3.9"/>
        </>
      )}
    </svg>
  );
}
