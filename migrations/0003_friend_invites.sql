-- «Invite a friend»: a link that lets someone start a family of their own. Works once: the row goes when it
-- is used. Only a hash is kept, so the link is shown only when it is made
create table friend_invites (
  code_hash    text primary key,
  household_id text not null references households(id) on delete cascade, -- who made it
  created_at   text not null,
  expires_at   text not null
);
create index friend_invites_household on friend_invites (household_id);
