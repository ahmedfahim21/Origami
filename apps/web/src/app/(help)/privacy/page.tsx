import { publicMetadata } from "@/lib/public-metadata";
import Link from "next/link";

export const metadata = publicMetadata("/privacy");

const sections = [
  ["What your Mac reads", "Opening Create can read selected text, accessible window contents, browser tab titles and URLs on your Mac. Suggest from Open Titles periodically matches titles locally when enabled. Turn it off in the menu bar or revoke permissions in System Settings → Privacy & Security. Collect reads the front selection and visible windows locally. It skips browser tab enumeration and works offline."],
  ["Signed-in tabs", "Selecting a browser tab can read its text on your Mac, even in the background. Building sends the reviewed text, browser name and page label. Origami does not copy your browser cookies. Choosing a public fetch sends the address without its query or fragment. If you enable source updates, Origami can send changed text from the same address while it runs. Stop updates before switching accounts on that site. A local hash helps match the window and address."],
  ["What you send", "Review selected sources before submitting. A signed-in window can contain private information. Text recognition runs on your Mac. Captures with fewer than 60 UTF-16 units of recognised text can send the image crop. Otherwise Origami sends the text. Holding Control and Option to talk sends audio for transcription."],
  ["Who processes a request", "Vercel hosts the web service. Sarvam processes speech, task selection and fact extraction. Anthropic’s Claude can process images, search requests and app generation or edits. For public web searches, Claude can send search terms derived from your request to Exa through Monid. Pasting links or choosing Mac sources skips that search. Public pages may receive requests for submitted URLs. Loading source photos can contact their hosts and reveal your IP address. Paper illustrations are bundled with Origami."],
  ["Website analytics", "We use Vercel Web Analytics to count visitors and page views. Origami removes query strings and fragments from page URLs and replaces saved app IDs and share tokens with generic labels before reporting them."],
  ["Accounts and saved apps", "Supabase handles authentication and stores accounts, saved apps, source details, interactions and usage records for allowances. The website uses cookies for your session. Delete an app from its menu when you no longer need it. Signing out leaves your saved apps in your account."],
  ["Share links", "Anyone with a link can see values, sources, quotations and future updates. Personal control settings stay private. Use Stop sharing before adding sensitive information. Revoking a link cannot recall copies someone already made."],
  ["Widgets and copies", "Origami saves supported plan measures such as completed tasks, problems solved, topics mastered and day progress with your controls. A linked widget follows the measure you choose while Origami runs. Floating windows, imported lists, snapshots and watch settings can remain on your Mac. People using the same Mac login may see them. Signing out clears linked widget files. Clear static publications and imports separately. Copy for Widget and Copy Snapshot replace your clipboard. Exports and pasted copies remain wherever you put them."],
];

export default function Privacy() {
  return <article className="mx-auto max-w-2xl">
    <h1>Privacy policy</h1>
    <p className="mt-4 text-lg">Your saved apps start private. You choose which sources to submit and when to share a result.</p>
    {sections.map(([title, body]) => <section className="mt-9" key={title}><h2>{title}</h2><p className="mt-2">{body}</p></section>)}
    <p className="mt-10 border-t pt-6"><Link href="/docs">Mac guide</Link> · <a href="https://github.com/ahmedfahim21/Origami/blob/main/GUIDE.md#privacy-and-sharing">Technical privacy notes</a></p>
  </article>;
}
