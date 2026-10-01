export function initScrollReveal(selector: string, reducedMotion: boolean): void {
  if (reducedMotion || !("IntersectionObserver" in window)) {
    return;
  }

  const elements = Array.from(document.querySelectorAll<HTMLElement>(selector));
  if (elements.length === 0) {
    return;
  }

  document.body.classList.add("js-reveal");

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.18, rootMargin: "0px 0px -10% 0px" }
  );

  for (const element of elements) {
    observer.observe(element);
  }
}
