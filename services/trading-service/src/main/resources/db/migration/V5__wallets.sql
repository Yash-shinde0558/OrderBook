-- Play money and materials. What an open order may need is set aside, so nobody can promise the same thing twice.
create table wallet (
    trader_id bigint        not null,
    asset     varchar(16)   not null, -- CASH, or the symbol of an instrument
    available numeric(19,6) not null check (available >= 0),
    reserved  numeric(19,6) not null check (reserved >= 0),
    primary key (trader_id, asset)
);
create table wallet_opening (
    trader_id bigint        primary key,
    value     numeric(19,6) not null, -- cash and materials at the prices of that day
    opened_at timestamptz   not null default now()
);
-- Orders that were already open when wallets arrived.
insert into wallet (trader_id, asset, available, reserved)
select trader_id, case side when 'BUY' then 'CASH' else instrument end, 0, sum(case side when 'BUY' then limit_price else 1 end * open_qty)
from limit_order where status in ('NEW', 'PARTIALLY_FILLED') and limit_price is not null group by 1, 2;
alter table order_audit_log drop constraint fk_order_audit_log_order;
alter table order_audit_log add constraint fk_order_audit_log_order foreign key (order_id) references limit_order (id) on delete cascade;
