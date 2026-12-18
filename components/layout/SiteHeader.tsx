import { onlineBookingConfigured } from "@/lib/booking/config";
import { pages, primaryNav } from "@/lib/site";
import { Wordmark } from "../brand/Wordmark";
import buttons from "../ui/button.module.css";
import { MotionChoice } from "../motion/MotionChoice";
import { BookLink } from "./BookLink";
import { MobileMenu } from "./MobileMenu";
import { NavLinks } from "./NavLinks";
import { ThemeChoices, ThemeToggle } from "./ThemeSwitch";
import styles from "./SiteHeader.module.css";

// Only paths and short labels need to cross the client boundary, never the page metadata.
function links(items: readonly { path: string; nav: string }[]) {
  return items.map(({ path, nav }) => ({ path, nav }));
}

const phoneGroups = [
  { label: "Getting here", items: [{ path: pages.arrival.path, nav: "I’m arriving today" }] },
  { label: "Your stay", items: links([pages.house, pages.rules, pages.menu, pages.faq]) },
  { label: "Explore", items: links([pages.vientiane, pages.trips, pages.guides, pages.about]) },
];

export function SiteHeader() {
  return (
    // Named inline (a CSS module would scope the name): the header holds still while pages change beneath it.
    <header className={styles.header} style={{ viewTransitionName: "site-header" }} data-site-header="">
      <div className={`container ${styles.inner}`}>
        <Wordmark />
        <nav aria-label="Main" className={styles.desktopNav}>
          <NavLinks items={links(primaryNav)} />
        </nav>
        <div className={styles.actions}>
          <ThemeToggle className={styles.themeToggle} />
          {/* On /book: the form, online booking's or the dates to send (app/book/page.tsx). */}
          <BookLink form={onlineBookingConfigured() ? "book-online" : "message"} className={`${buttons.button} ${buttons.primary} ${buttons.small}`}>
            Book
          </BookLink>
          <MobileMenu className={styles.mobileMenu} summaryClassName={styles.menuButton}>
            <nav aria-label="Main" className={styles.mobilePanel}>
              {phoneGroups.map(({ label, items }) => (
                <NavLinks key={label} label={label} items={items} />
              ))}
              <div className={styles.mobilePrefs}>
                <ThemeChoices tone="page" />
                <MotionChoice tone="page" />
              </div>
            </nav>
          </MobileMenu>
        </div>
      </div>
    </header>
  );
}
