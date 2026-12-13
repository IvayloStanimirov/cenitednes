// Site navigation and logo. Plain module (no hooks): shared by the client Header and the server Footer.

export const NAV = [
  { href: "/products", label: "Продукти", hint: "Всички следени стоки" },
  { href: "/grad", label: "Градове", hint: "Цените по градове" },
  { href: "/koshnitsa", label: "Кошница", hint: "Колко струва кошницата" },
  { href: "/zashto", label: "Защо?", hint: "Защо цените са такива" },
  { href: "/evropa", label: "Европа", hint: "Хърватия, Сърбия, Румъния" },
  { href: "/stores", label: "Магазини", hint: "Веригите и обектите" },
  { href: "/about", label: "Относно", hint: "За проекта" },
];

export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className={className}>
      <rect width="32" height="32" rx="9" fill="var(--color-primary)" />
      <path d="M9 11h2.2l2.3 9.2h8.2l2-6.7H12.6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="14.6" cy="23.6" r="1.5" fill="#fff" />
      <circle cx="20.6" cy="23.6" r="1.5" fill="#fff" />
    </svg>
  );
}
