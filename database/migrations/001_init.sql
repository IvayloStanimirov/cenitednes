-- Цените днес — initial schema (PoC, CD03)
-- PostgreSQL 16+. Money is NUMERIC, never float.
-- Conventions: *_at = timestamptz, observation_date = the business day the price applies to (Europe/Sofia).

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------- reference data
CREATE TABLE data_sources (
    id              smallserial PRIMARY KEY,
    code            text NOT NULL UNIQUE,            -- 'kzp_opendata', 'fantastico_direct', ...
    name            text NOT NULL,
    kind            text NOT NULL CHECK (kind IN ('official_aggregate', 'retailer_file', 'retailer_api', 'retailer_web')),
    base_url        text,
    licence_note    text,
    is_active       boolean NOT NULL DEFAULT true
);

CREATE TABLE locations (
    ekatte          char(5) PRIMARY KEY,             -- NSI EKATTE code, always 5 digits with leading zeros
    name_bg         text,                            -- NULL = code seen in data but not in the register
    name_en         text,
    municipality    text,
    population      integer,
    is_verified     boolean NOT NULL DEFAULT true
);

CREATE TABLE categories (
    id              smallint PRIMARY KEY,            -- KZP nomenclature code (art. 68п list), 1..101
    name_bg         text NOT NULL,
    public_group    text NOT NULL,                   -- grouping shown on the website
    reference_unit  text NOT NULL CHECK (reference_unit IN ('kg', 'l', 'pc')),
    is_loose        boolean NOT NULL DEFAULT false,  -- sold by weight; KZP price is per 1 kg unless name says otherwise
    sort_order      smallint
);

CREATE TABLE retailers (
    id              serial PRIMARY KEY,
    eik             text NOT NULL UNIQUE,            -- company id from the KZP file name
    name            text NOT NULL,                   -- as published (brand + legal entity)
    brand           text,                            -- curated display brand, e.g. 'Фантастико' for two legal entities
    slug            text UNIQUE,
    website         text,
    first_seen      date NOT NULL,
    last_seen       date NOT NULL
);

CREATE TABLE stores (
    id              serial PRIMARY KEY,
    retailer_id     integer NOT NULL REFERENCES retailers(id),
    store_key       text NOT NULL,                   -- normalised source name, the identity within a retailer
    source_name     text NOT NULL,                   -- latest name exactly as published
    ekatte          char(5) REFERENCES locations(ekatte),
    is_online       boolean NOT NULL DEFAULT false,
    first_seen      date NOT NULL,
    last_seen       date NOT NULL,
    UNIQUE (retailer_id, store_key)
);
CREATE INDEX stores_ekatte_idx ON stores (ekatte);

-- ---------------------------------------------------------------- products
-- An article as one retailer publishes it (code is stable per retailer by KZP rules).
CREATE TABLE retailer_products (
    id              serial PRIMARY KEY,
    retailer_id     integer NOT NULL REFERENCES retailers(id),
    retailer_code   text NOT NULL,
    source_name     text NOT NULL,
    category_id     smallint REFERENCES categories(id),
    pack_count      smallint,                        -- 6 in '6x1.5 л'
    unit_qty        numeric(12,4),                   -- quantity of one unit in reference unit (kg / l / pc)
    total_qty       numeric(12,4),                   -- pack_count * unit_qty
    qty_unit        text CHECK (qty_unit IN ('kg', 'l', 'pc')),
    qty_basis       text CHECK (qty_basis IN ('parsed_name', 'category_loose', 'manual')),
    first_seen      date NOT NULL,
    last_seen       date NOT NULL,
    UNIQUE (retailer_id, retailer_code)
);
CREATE INDEX retailer_products_category_idx ON retailer_products (category_id);
CREATE INDEX retailer_products_name_trgm ON retailer_products USING gin (lower(source_name) gin_trgm_ops);

CREATE TABLE product_identifiers (
    retailer_product_id integer NOT NULL REFERENCES retailer_products(id) ON DELETE CASCADE,
    id_type         text NOT NULL CHECK (id_type IN ('ean13', 'gtin14', 'retailer_code')),
    value           text NOT NULL,
    PRIMARY KEY (retailer_product_id, id_type, value)
);
CREATE INDEX product_identifiers_value_idx ON product_identifiers (id_type, value);

-- Canonical (normalised) products. Level 1 = identical article across retailers.
CREATE TABLE products (
    id              serial PRIMARY KEY,
    slug            text NOT NULL UNIQUE,
    name_bg         text NOT NULL,
    brand           text,
    category_id     smallint REFERENCES categories(id),
    unit_qty        numeric(12,4),
    qty_unit        text CHECK (qty_unit IN ('kg', 'l', 'pc')),
    attributes      jsonb NOT NULL DEFAULT '{}',     -- fat %, size class, origin ...
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE product_matches (
    retailer_product_id integer PRIMARY KEY REFERENCES retailer_products(id) ON DELETE CASCADE,
    product_id      integer NOT NULL REFERENCES products(id),
    match_level     text NOT NULL CHECK (match_level IN ('identical', 'similar')),
    method          text NOT NULL CHECK (method IN ('ean', 'rule', 'manual')),
    status          text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'confirmed', 'rejected')),
    reviewed_by     text,
    reviewed_at     timestamptz,
    note            text
);
CREATE INDEX product_matches_product_idx ON product_matches (product_id);

-- ---------------------------------------------------------------- provenance
CREATE TABLE raw_files (
    id              bigserial PRIMARY KEY,
    source_id       smallint NOT NULL REFERENCES data_sources(id),
    url             text NOT NULL,
    storage_path    text NOT NULL,                   -- where the original bytes are archived
    sha256          char(64) NOT NULL,
    bytes           bigint NOT NULL,
    observation_date date NOT NULL,
    fetched_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (source_id, sha256)
);

CREATE TABLE import_runs (
    id              bigserial PRIMARY KEY,
    source_id       smallint NOT NULL REFERENCES data_sources(id),
    raw_file_id     bigint REFERENCES raw_files(id),
    observation_date date,
    started_at      timestamptz NOT NULL DEFAULT now(),
    finished_at     timestamptz,
    status          text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'success', 'partial', 'failed', 'skipped')),
    stats           jsonb NOT NULL DEFAULT '{}',
    error           text
);
CREATE INDEX import_runs_source_date_idx ON import_runs (source_id, observation_date);

CREATE TABLE data_quality_issues (
    id              bigserial PRIMARY KEY,
    import_run_id   bigint NOT NULL REFERENCES import_runs(id) ON DELETE CASCADE,
    retailer_eik    text,
    file_name       text,
    line_no         integer,
    severity        text NOT NULL CHECK (severity IN ('error', 'warning', 'info')),  -- error = row rejected
    code            text NOT NULL,
    detail          text,
    raw_line        text
);
CREATE INDEX dqi_run_code_idx ON data_quality_issues (import_run_id, code);

-- ---------------------------------------------------------------- prices
-- One row = one price of one article in one store on one day from one source.
-- Monthly range partitions; re-import of a (source, date) is delete + insert in one transaction.
CREATE TABLE price_observations (
    observation_date    date     NOT NULL,
    source_id           smallint NOT NULL,
    store_id            integer  NOT NULL,
    retailer_product_id integer  NOT NULL,
    regular_price       numeric(12,4) NOT NULL CHECK (regular_price > 0),
    promo_price         numeric(12,4)          CHECK (promo_price > 0 AND promo_price < regular_price),
    currency            char(3)  NOT NULL DEFAULT 'EUR',
    import_run_id       bigint   NOT NULL,
    PRIMARY KEY (observation_date, source_id, store_id, retailer_product_id)
) PARTITION BY RANGE (observation_date);

CREATE INDEX price_obs_product_idx ON price_observations (retailer_product_id, observation_date);

-- Helper: create the monthly partition for a date if missing (called by the loader).
CREATE OR REPLACE FUNCTION ensure_price_partition(d date) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    start_d date := date_trunc('month', d)::date;
    end_d   date := (date_trunc('month', d) + interval '1 month')::date;
    pname   text := format('price_observations_%s', to_char(start_d, 'YYYY_MM'));
BEGIN
    IF to_regclass(pname) IS NULL THEN
        EXECUTE format('CREATE TABLE %I PARTITION OF price_observations FOR VALUES FROM (%L) TO (%L)', pname, start_d, end_d);
    END IF;
END $$;

-- Effective price the shopper pays without conditions known to us.
CREATE OR REPLACE FUNCTION effective_price(regular numeric, promo numeric) RETURNS numeric
    LANGUAGE sql IMMUTABLE AS $$ SELECT COALESCE(promo, regular) $$;

-- ---------------------------------------------------------------- aggregates
-- Pre-computed per day / retailer article / settlement: what the product page needs.
-- Physical stores only (online shops are shown separately). One source per row: sources are never mixed.
CREATE TABLE price_aggregates (
    observation_date    date     NOT NULL,
    source_id           smallint NOT NULL REFERENCES data_sources(id),
    retailer_product_id integer  NOT NULL REFERENCES retailer_products(id),
    ekatte              char(5)  NOT NULL,
    store_count         integer  NOT NULL,
    min_price           numeric(12,4) NOT NULL,    -- of effective price
    max_price           numeric(12,4) NOT NULL,
    min_regular_price   numeric(12,4) NOT NULL,
    max_regular_price   numeric(12,4) NOT NULL,
    promo_store_count   integer  NOT NULL,
    min_unit_price      numeric(12,4),             -- per kg / l / pc
    PRIMARY KEY (observation_date, source_id, ekatte, retailer_product_id)
);
CREATE INDEX price_aggregates_product_idx ON price_aggregates (retailer_product_id, observation_date);

COMMIT;
