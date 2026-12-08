-- PoC comparisons (brief §22 item 11). Run with psql -v date=2026-12-07 -v ekatte=68134 -f ...
-- Level 2 ("сходни продукти") = same KZP category; Level 1 ("идентични") needs EAN or a confirmed match.

\set ON_ERROR_STOP on
\pset footer off

-- 1. Category overview in one settlement: per retailer cheapest article by unit price
\echo '== 1. Най-ниска цена за единица мярка по верига (ниво 2, сходни продукти)'
WITH latest AS (
    SELECT pa.*, rp.source_name, rp.category_id, rp.total_qty, rp.qty_unit, rp.qty_basis,
           coalesce(r.brand, r.name) AS brand
    FROM price_aggregates pa
    JOIN retailer_products rp ON rp.id = pa.retailer_product_id
    JOIN retailers r ON r.id = rp.retailer_id
    JOIN categories c ON c.id = rp.category_id
    WHERE pa.observation_date = :'date' AND pa.ekatte = :'ekatte'
      AND rp.category_id IN (6, 7, 12, 31, 38, 42)
      AND rp.qty_unit = c.reference_unit          -- only comparable units
), ranked AS (
    SELECT l.*, row_number() OVER (PARTITION BY category_id, brand ORDER BY min_unit_price, min_price) rn,
           count(*) OVER (PARTITION BY category_id, brand) articles
    FROM latest l
)
SELECT c.id AS cat, left(c.name_bg, 28) AS category, left(brand, 22) AS retailer, articles,
       left(source_name, 42) AS cheapest_article, min_price AS price, min_unit_price AS unit_price,
       c.reference_unit AS per, qty_basis
FROM ranked JOIN categories c ON c.id = ranked.category_id
WHERE rn = 1
ORDER BY c.id, min_unit_price
LIMIT 80;

-- 2. Same article, different stores of one chain: price spread inside the settlement
\echo '== 2. Една и съща верига, различни обекти: разлики в цената на един артикул'
SELECT coalesce(r.brand, left(r.name, 22)) AS retailer, left(rp.source_name, 45) AS article,
       pa.store_count, pa.min_price, pa.max_price, round(pa.max_price - pa.min_price, 2) AS spread
FROM price_aggregates pa
JOIN retailer_products rp ON rp.id = pa.retailer_product_id
JOIN retailers r ON r.id = rp.retailer_id
WHERE pa.observation_date = :'date' AND pa.ekatte = :'ekatte' AND rp.category_id IN (6, 7, 12, 42)
  AND pa.store_count > 1 AND pa.max_price > pa.min_price
ORDER BY spread DESC
LIMIT 10;

-- 3. Level 1: identical articles across retailers via a shared global EAN-13
\echo '== 3. Идентични артикули между вериги по EAN-13 (ниво 1)'
SELECT pi.value AS ean, count(DISTINCT rp.retailer_id) AS retailers,
       string_agg(DISTINCT coalesce(r.brand, left(r.name, 18)) || ': ' || left(rp.source_name, 30), ' | ') AS names
FROM product_identifiers pi
JOIN retailer_products rp ON rp.id = pi.retailer_product_id
JOIN retailers r ON r.id = rp.retailer_id
WHERE pi.id_type = 'ean13'
GROUP BY pi.value
HAVING count(DISTINCT rp.retailer_id) > 1
ORDER BY retailers DESC, ean
LIMIT 10;

-- 4. Day-over-day: share of (store, article) prices that changed
\echo '== 4. Дневни промени (съпоставими наблюдения)'
SELECT cur.observation_date,
       count(*) AS comparable,
       count(*) FILTER (WHERE cur.regular_price <> prev.regular_price) AS regular_changed,
       count(*) FILTER (WHERE cur.promo_price IS DISTINCT FROM prev.promo_price) AS promo_changed,
       round(100.0 * count(*) FILTER (WHERE cur.regular_price <> prev.regular_price
                                       OR cur.promo_price IS DISTINCT FROM prev.promo_price) / count(*), 2) AS pct_any_change
FROM price_observations cur
JOIN price_observations prev
  ON prev.observation_date = cur.observation_date - 1 AND prev.source_id = cur.source_id
 AND prev.store_id = cur.store_id AND prev.retailer_product_id = cur.retailer_product_id
GROUP BY cur.observation_date
ORDER BY 1;
