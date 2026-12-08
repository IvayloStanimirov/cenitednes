import Link from "next/link";
import { Container } from "@/components/ui";

export const metadata = { title: { absolute: "Страницата не е намерена | Цените днес" }, robots: { index: false } };

export default function NotFound() {
  return (
    <Container className="max-w-2xl space-y-4 py-10">
      <p className="text-sm font-semibold text-muted">Грешка 404</p>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Страницата не е намерена</h1>
      <p className="text-lg">Адресът може да е грешен или продуктът вече да не се следи.</p>
      <ul className="flex flex-wrap gap-3">
        <li>
          <Link href="/" className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 font-semibold text-white no-underline hover:bg-accent">
            Към началото
          </Link>
        </li>
        <li>
          <Link href="/products" className="inline-flex min-h-11 items-center rounded-md border border-primary px-4 font-semibold text-primary no-underline hover:bg-bg2">
            Всички продукти
          </Link>
        </li>
      </ul>
    </Container>
  );
}
