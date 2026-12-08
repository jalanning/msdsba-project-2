# Final Project

## Quote quantity, removal, and date fields

For a fresh database, the quote and counter-proposal columns are included in `sql.txt`.


## Order workflow

Accepting a quote creates an order linked to the accepted client response. Orders begin as `scheduled` and can then be completed or cancelled. Completing an order records its completion date. Clients can view their orders at `/app/orders`, and administrators can manage them at `/admin/orders`.
