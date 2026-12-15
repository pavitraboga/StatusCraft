import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import classes from "./auth.module.css";

// (auth) in parentheses is a "route group": it lets /login and /signup share
// this layout WITHOUT adding "/auth" to their URLs.
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className={classes.screen}>
      <div className={classes.column}>
        <Link href="/" className={classes.brand} style={{ display: "inline-block" }}>
          <Wordmark />
        </Link>
        {children}
      </div>
    </main>
  );
}
