import Link from "next/link";
import { Breadcrumbs, Container } from "@/components/ui";
import { CONTACT_EMAIL, KZP_OPENDATA_URL, SITE_NAME } from "@/lib/config";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Относно",
  description: "„Цените днес“ е независим и безплатен проект за сравнение на цените на основни стоки в България. Не е официален сайт на КЗП.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <Container className="max-w-3xl">
      <Breadcrumbs items={[{ href: "/", label: "Начало" }, { label: "Относно" }]} />
      <article className="space-y-6 text-lg">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Относно „{SITE_NAME}“</h1>
        <p>
          „{SITE_NAME}“ помага да видите бързо къде основните стоки — мляко, хляб, яйца, олио, захар, плодове и зеленчуци —
          са най-евтини във вашия град. Показваме цените по вериги, по населени места и как се променят във времето.
        </p>
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Независим проект</h2>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              Това <strong>не е официалният сайт на КЗП</strong> (Комисия за защита на потребителите). Използваме
              публикуваните от КЗП{" "}
              <a href={KZP_OPENDATA_URL} className="text-primary underline" rel="noopener">
                отворени данни „Колко струва“
              </a>
              .
            </li>
            <li>Не сме свързани с търговските вериги и не получаваме заплащане от тях.</li>
            <li>
              <strong>Не продаваме</strong> нищо и не приемаме поръчки. Цените са само за информация.
            </li>
            <li>Сайтът е безплатен, без регистрация, без реклами и без проследяващи бисквитки.</li>
          </ul>
        </section>
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Откъде идват цените</h2>
          <p>
            Търговците са задължени по закон да подават всеки ден цените си към КЗП. Ние всеки ден взимаме публикувания от
            КЗП файл, подреждаме цените по продуктови групи и ги сравняваме по цена за килограм, литър или брой. Подробности
            има в{" "}
            <Link href="/methodology" className="text-primary underline">
              методологията
            </Link>
            .
          </p>
        </section>
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Контакт</h2>
          <p>
            Забелязали сте грешна цена или имате предложение? Пишете ни на{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-primary underline">
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </section>
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Как да проверите цена</h2>
          <p>
            До цените има връзка „Провери в КЗП“. Тя отваря същото сравнение — продуктовата група и населеното място — в
            официалния сайт{" "}
            <a href="https://kolkostruva.bg/compare" className="text-primary underline" rel="noopener">
              „Колко струва“ на КЗП
            </a>
            , където са данните, подадени от самите вериги.
          </p>
        </section>
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Изображения</h2>
          <p>
            Изображенията на продуктите са илюстрации, а не снимки на конкретния артикул или марка. Те са от{" "}
            <a href="https://github.com/microsoft/fluentui-emoji" className="text-primary underline" rel="noopener">
              Fluent Emoji
            </a>{" "}
            на Microsoft (лиценз MIT).
          </p>
        </section>
      </article>
    </Container>
  );
}
