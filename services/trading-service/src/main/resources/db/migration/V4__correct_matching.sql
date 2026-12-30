-- What can be traded. Locking its row is how one instrument's book is changed by one transaction at a time.
create table instrument (
    symbol          varchar(16)   primary key,
    name            varchar(60)   not null,
    unit            varchar(20)   not null,
    tick_size       numeric(19,6) not null check (tick_size > 0),
    reference_price numeric(19,6) not null check (reference_price > 0),
    halted          boolean       not null default false
);
insert into instrument (symbol, name, unit, tick_size, reference_price) values
    ('CORK',   'Cork',     'bale',  0.01,  84.00),
    ('SALT',   'Sea salt', 'sack',  0.01,  12.50),
    ('INDIGO', 'Indigo',   'kilo',  0.05, 146.00),
    ('COPPER', 'Copper',   'plate', 0.05, 231.00),
    ('MARBLE', 'Marble',   'slab',  0.50, 640.00),
    ('WOOL',   'Wool',     'fleece',0.01,  38.20);
-- Whatever was traded before stays tradable.
insert into instrument (symbol, name, unit, tick_size, reference_price)
select instrument, instrument, 'unit', 0.01, coalesce(max(limit_price), 1) from limit_order group by instrument
on conflict do nothing;
alter table limit_order add constraint fk_limit_order_instrument foreign key (instrument) references instrument (symbol);

-- Cancelling used to set open_qty to 0, which made a cancelled order look filled. Keep the filled quantity itself.
alter table limit_order add column filled_qty bigint;
update limit_order o set filled_qty = case when o.status = 'CANCELLED'
    then least(o.original_qty, coalesce((select sum(f.quantity) from trade_fill f where o.id in (f.buy_order_id, f.sell_order_id)), 0))
    else o.original_qty - o.open_qty end;
alter table limit_order alter column filled_qty set not null;
alter table limit_order add constraint filled_within_quantity check (filled_qty between 0 and original_qty);

-- Place in the queue at a price. The creation time is not enough: an order that moves goes to the back.
create sequence order_priority_seq;
alter table limit_order add column priority bigint;
update limit_order o set priority = q.n from (select id, row_number() over (order by created_at, id) n from limit_order) q where q.id = o.id;
select setval('order_priority_seq', coalesce(max(priority), 0) + 1, false) from limit_order;
alter table limit_order alter column priority set not null;

-- Market orders that found nobody used to stay open for good.
alter table limit_order add column cancel_reason varchar(24);
update limit_order set status = 'CANCELLED', open_qty = 0, cancel_reason = 'NO_LIQUIDITY' where order_type = 'MARKET' and status in ('NEW', 'PARTIALLY_FILLED');

-- The client chooses this id to make a retry safe, so it only has to be unique for one trader.
alter table limit_order drop constraint limit_order_client_order_id_key;
alter table limit_order add constraint one_client_order_id_per_trader unique (trader_id, client_order_id);

create index idx_limit_order_resting on limit_order (instrument, side, limit_price, priority) where status in ('NEW', 'PARTIALLY_FILLED');

-- Events are stored with the change they describe and sent afterwards, so neither can exist without the other.
create table outbox_event (
    seq          bigint generated always as identity primary key,
    topic        varchar(80)  not null,
    message_key  varchar(64)  not null,
    payload      text         not null,
    created_at   timestamptz  not null default now(),
    published_at timestamptz
);
create index idx_outbox_waiting on outbox_event (seq) where published_at is null;
