-- Which side came and took what was waiting. Unknown for older trades.
alter table trade_history add column taker_side varchar(8);
create index idx_trade_history_recent on trade_history (instrument, id desc);
