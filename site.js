const languageToggle = document.querySelector('.language');
const translations = [...document.querySelectorAll('[data-zh], [data-zh-label], [data-zh-alt]')].map(element => ({
  element,
  english: element.dataset.zh === undefined ? null : element.innerHTML,
  label: element.getAttribute('aria-label'),
  alt: element.getAttribute('alt')
}));

function setLanguage(language) {
  document.documentElement.lang = language;
  const chinese = language === 'zh-Hans';
  for (const { element, english, label, alt } of translations) {
    if (english !== null) {
      if (chinese) element.textContent = element.dataset.zh;
      else element.innerHTML = english;
    }
    if (element.dataset.zhLabel) element.setAttribute('aria-label', chinese ? element.dataset.zhLabel : label);
    if (element.dataset.zhAlt) element.setAttribute('alt', chinese ? element.dataset.zhAlt : alt);
  }
}

languageToggle.addEventListener('click', () => {
  setLanguage(document.documentElement.lang === 'en' ? 'zh-Hans' : 'en');
});
languageToggle.hidden = false;
