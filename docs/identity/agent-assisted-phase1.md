# Nigeria Agent-Assisted Phase 1 Registration

## Shared form contract
- Farmer self-registration: `app/verification.tsx`
- Agent-assisted intake: `app/agent/register.tsx`
- Both render the same `src/components/identity/PhaseOneRegistrationFields.tsx` component.
- Both obtain field and document definitions from the active Nigeria jurisdiction configuration. Do not duplicate Nigeria field lists in either screen.
- NIN and BVN remain dedicated encrypted values, never ordinary payload fields.
- The mandatory NIN slip and optional account statement / government-issued supporting documents come from the same configuration snapshot.

## Assisted intake lifecycle
1. An active Agent confirms that the farmer expressly authorised the assistance.
2. The Agent creates a pending Nigeria intake. The backend requires an activated Nigeria configuration, validates NIN/BVN and encrypts the phone, NIN and BVN using the identity vault key. A keyed HMAC of the phone is used only for later matching.
3. The Agent uploads evidence to the private identity bucket under an Agent-owned path. The intake document metadata is private and cannot be read directly through PostgREST.
4. The Agent submits the intake. It becomes `awaiting_farmer_claim`; it is not yet an identity case and is not visible in the Admin review queue.
5. The farmer creates their own GAIA account, completes the existing GAIA Nigerian phone-verification workflow, and taps **Find & Claim my Agent-assisted application** in Phase 1 Verification.
6. The claim RPC matches only a verified Nigerian phone belonging to the authenticated farmer. It creates the canonical farmer-owned identity case, copies encrypted identifiers and document metadata, records the assisting Agent and consent attestation, and moves the intake to `claimed`.
7. The farmer reviews the claimed draft in the normal Phase 1 screen, waits for document scanning to clear, and submits it using the same farmer self-service submission path. Until the farmer submits, the case remains a draft and is not visible in the Admin review queue.
8. The canonical document scanner processes the copied documents. Admin final approval remains blocked until evidence is cleared and all normal Admin decision gates pass.

## Security boundaries
- Agent-assisted intake is Nigeria-only and checks the active Agent role server-side.
- The Agent cannot create or set the farmer's password. GAIA's phone Auth provider is disabled; the existing custom phone-verification flow requires a farmer-owned authenticated account. Therefore the Agent prepares the pending intake and the farmer claims it after their own signup and phone verification.
- The pending intake tables have RLS enabled, no client table grants, and are accessed only through scoped RPCs.
- Agents can resume only their own intake. Sensitive identifiers are never returned by resume RPCs.
- Once claimed, the Agent loses access to the uploaded document objects. The farmer and authorised jurisdiction Admins retain scoped access.
- Only an authorised Admin can make the final identity decision. Agent assistance does not confer review or approval privileges.
- The Nigeria draft/activation gate is enforced by the database and Edge/backend paths. Do not enable or bypass it without legal/configuration review and authorised activation.

## Operational limitation
The current production project has no active Nigeria Phase 1 configuration. The workflow is deployed but cannot create new assisted intakes or self-registration cases until the Nigeria configuration is formally reviewed and activated. This is intentional.
