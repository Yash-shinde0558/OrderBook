-- The queue at a price follows the trading service, which moves an order to the back when it is repriced.
alter table order_book_row add column priority bigint not null default 0;
update order_book_row set priority = id;
-- Market data is public. Who placed an order is not, so it is not kept here at all.
alter table order_book_row drop column trader_id;
create index idx_book_side on order_book_row (instrument, side, status, limit_price, priority);
