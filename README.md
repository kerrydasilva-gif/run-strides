# runstrides.ca

STRIDES website: homepage, pace calculator, privacy policy, member sign-up with Garmin, and the coach page.

## Pages
- `/` homepage, `/pace.html`, `/privacy.html`
- `/join.html` member sign-up, then Garmin connection
- `/coach.html` coach login: build sessions, see members, send to Garmin

## Settings to add in Netlify (Site configuration → Environment variables)
- `COACH_PASSWORD`: the password you and Dennis use on /coach.html
- `SESSION_SECRET`: any long random phrase (at least 16 characters). Keeps coach logins secure.
- `GARMIN_CLIENT_ID` and `GARMIN_CLIENT_SECRET`: add these once Garmin approves STRIDES.

In the Garmin developer portal, set the redirect URL to `https://runstrides.ca/api/garmin/callback`.

## Where things live
- `netlify/functions/`: the private server code (sign-up, Garmin connection, coach tools)
- `netlify/lib/garmin.mjs`: everything Garmin-specific. Check the Training API paths and fields against Garmin's Training API document once approved.
- Member and session data is stored in Netlify Blobs on the same Netlify site.
