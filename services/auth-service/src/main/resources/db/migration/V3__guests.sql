-- Visitors who only want to look around get an account without choosing anything. Forgotten after a week.
alter table trader_account add column guest boolean not null default false;
