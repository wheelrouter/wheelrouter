# WheelRouter

This context describes WheelRouter users, model inference, and financial
accountability across the gateway, customers, and providers.

## Language

**WheelRouter User**:
A person with one product identity across customer and authorized operator
experiences; their roles determine which business records and actions they may access.
_Avoid_: Frontend account plus backend account, connected core account.

**Supply Account**:
A provider-side account through which model capacity is supplied. It is
distinct from the WheelRouter User receiving that capacity or operating it.
_Avoid_: Customer login, frontend account.

**Generation**:
A logical inference operation with its own identity, outcome, and usage and
financial evidence; it may involve several Provider Attempts.
_Avoid_: Provider response, provider request.

**Gateway Request**:
A caller's request received by the gateway, with an identity distinct from
provider-assigned request identifiers and the Generation it initiates.
_Avoid_: Upstream request, provider request ID.

**Provider Attempt**:
One execution dispatched to a particular provider endpoint for a Generation,
with its own identity, funding source, outcome, and cost evidence. A retry
that dispatches again is another Provider Attempt.
_Avoid_: Retry count, selected provider.

**Price Snapshot**:
An immutable version of the applicable provider cost and customer pricing
terms, including their billing units and model or endpoint scope. It is the
basis for an estimate or Settlement, rather than an amount already incurred.
_Avoid_: Current price, estimated cost.

**Provider Funding Source**:
The party and provider account responsible for the upstream cost of a
Provider Attempt. BYOK means the customer funds that provider account;
whether the platform also charges the customer is a separate pricing and
authorization decision.
_Avoid_: Free request, platform charge authorization.

**Platform Charge Authorization**:
The effective permission and maximum amount the platform may charge a
customer for a Generation under agreed scope and pricing terms. Provider
Funding Source, available balance, and incurred provider cost do not by
themselves grant this permission.
_Avoid_: Provider funding source, wallet balance, actual cost.

**Reservation**:
A temporary commitment of available customer funds or budget against an
authorized Generation while its financial outcome remains unresolved. It
reduces what is available for other work without being a settled charge.
_Avoid_: Debit, final charge.

**Settlement**:
The final financial determination for a Generation from its Price Snapshots,
authorization, and Provider Attempt evidence, distinguishing provider costs,
customer charges, and remaining reserved funds. Repeating the same final
determination does not create another customer charge.
_Avoid_: Provider invoice, usage estimate.

**Unknown Cost**:
A cost for which available evidence cannot yet establish the amount,
including after cancellation or lost usage evidence. `null` represents that
unknown fact; `0` represents an amount established to be zero, so Unknown Cost
alone does not establish that reserved funds are safe to release.
_Avoid_: Zero cost, free, failed means unbilled.
