"use client";

import { PhotoLink } from "@/components/gallery/PhotoLink";
import { PhotoFrame } from "@/components/PhotoFrame";
import buttons from "@/components/ui/button.module.css";
import { ArrowIcon } from "@/components/ui/icons";
import { photos } from "@/content/photos";
import styles from "./HousePhotos.module.css";

const views = ["dormCorridor", "podCurtain", "wallOfJars"] as const;

export function HousePhotos() {
  return (
    <section aria-labelledby="house-photos" className={`container ${styles.photos}`}>
      <div className={styles.heading}>
        <h2 id="house-photos">Inside the house</h2>
        <PhotoLink start="podCurtain" href="/book#photos" className={`${buttons.textLink} ${styles.all}`}>
          <span>See all photos</span>
          <ArrowIcon />
        </PhotoLink>
      </div>
      <ul role="list" className={styles.grid}>
        {views.map((key, index) => {
          const photo = photos[key];
          return (
            <li key={key}>
              <PhotoLink start={key}>
                <PhotoFrame
                  real
                  mat={false}
                  caption={photo.caption}
                  photo={photo}
                  drawing={photo.drawing}
                  aspect={photo.size.join(" / ")}
                  sizes={
                    index === 0
                      ? "(min-width: 82rem) 28rem, (min-width: 40rem) 35vw, 80vw"
                      : "(min-width: 82rem) 23rem, (min-width: 40rem) 30vw, 66vw"
                  }
                />
              </PhotoLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
