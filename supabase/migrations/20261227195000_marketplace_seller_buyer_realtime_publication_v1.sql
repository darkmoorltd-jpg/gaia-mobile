-- Enable Postgres Changes for the marketplace records consumed by
-- Seller Centre and Buyer Order Intelligence. All five tables already have RLS.
alter publication supabase_realtime add table
  public.marketplace_orders,
  public.marketplace_escrow,
  public.marketplace_listings,
  public.marketplace_reviews,
  public.marketplace_disputes;
