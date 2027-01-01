-- Each «send me a code» is its own request: wrong guesses or new requests by someone else cannot spoil the
-- code a person just got. The address is kept only as a keyed hash, because the rows outlive a deleted family
-- for up to a day (the limits count them). Codes live 10 minutes, so the old rows can go
drop table login_codes;
create table login_codes (
  id           integer primary key,
  address_hash text not null,
  request_hash text not null unique,
  code_hash    text not null,
  ip           text not null,                      -- IPv6: the network (/64), not the single address
  attempts     integer not null default 0,
  created_at   text not null,
  expires_at   text not null
);
create index login_codes_address on login_codes (address_hash, created_at);
