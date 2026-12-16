# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## SMS verification

Veritas AI uses eSMS Africa's managed eSMS Verify service for phone registration and login. The server starts and checks verifications through the project's eSMS Africa connector; one-time codes and test sandbox codes are never stored or returned to the browser. Resends use the existing eSMS verification, and the pending verification ID stays in the encrypted session cookie.

Optional server configuration:
- `ESMS_VERIFY_APP_ID`: an eSMS Verify App ID for its configured brand, template, country allow-list and code policy.
- `ESMS_SENDER_ID`: an approved sender ID for inline verification requests where the destination requires one.

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS
