# Final Project

## Database schema

For a fresh database, use `sql.txt`.

These updates simplify counterproposals, convert legacy quote pricing into line
items and totals, and add dispute resolution when a bill is paid.

## Order workflow

Accepting a quote creates an order linked to the accepted client response. Orders begin as `scheduled` and can then be completed or cancelled. Completing an order records its completion date. Clients can view their orders at `/app/orders`, and administrators can manage them at `/admin/orders`.
