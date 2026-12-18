import Link from "next/link";
import { PhotoFrame } from "@/components/PhotoFrame";
import buttons from "@/components/ui/button.module.css";
import { ArrowIcon } from "@/components/ui/icons";
import { photos } from "@/content/photos";
import { pages } from "@/lib/site";
import styles from "./HousePhotos.module.css";

const views = [photos.dormCorridor, photos.podCurtain, photos.wallOfJars];

export function HousePhotos() {
  return (
    <section aria-labelledby="house-photos" className={`container ${styles.photos}`}>
      <div className={styles.heading}>
        <h2 id="house-photos">Inside the house</h2>
        <Link href={`${pages.book.path}#photos`} className={buttons.textLink} transitionTypes={["nav-forward"]}>
          <span>See all photos</span>
          <ArrowIcon />
        </Link>
      </div>
      <ul role="list" className={styles.grid}>
        {views.map((photo, index) => (
          <li key={photo.src}>
            <PhotoFrame
              real
              mat={false}
              caption={photo.caption}
              photo={photo}
              drawing={photo.drawing}
              aspect={photo.size.join(" / ")}
              sizes={
                index === 0
                  ? "(min-width: 82rem) 28rem, (min-width: 40rem) 35vw, 90vw"
                  : "(min-width: 82rem) 23rem, (min-width: 40rem) 30vw, 45vw"
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
