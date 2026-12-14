export const platform =
  typeof window !== 'undefined' &&
  window.parent !== window &&
  /^[a-f0-9]{24}\.demo\.localhost$/.test(window.location.hostname);

export const chinese =
  platform &&
  (() => {
    const lang = new URLSearchParams(window.location.search).get('lang');
    if (lang === 'zh-CN' || lang === 'en') sessionStorage.setItem('nod.language', lang);
    return sessionStorage.getItem('nod.language') === 'zh-CN';
  })();

export function uiText(english: string, translation: string) {
  return chinese ? translation : english;
}
