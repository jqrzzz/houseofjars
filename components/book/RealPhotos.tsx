"use client";

import { gallery } from "@/components/gallery/gallery";
import { PhotoLink } from "@/components/gallery/PhotoLink";
import { PhotoFrame } from "@/components/PhotoFrame";
import { photos } from "@/content/photos";
import styles from "./RealPhotos.module.css";

/** Every photo stays visible at its natural proportions, even without scripts. */
export function RealPhotos() {
  return (
    <ul role="list" className={styles.grid}>
      {gallery.map(({ key }) => {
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
                sizes="(min-width: 42rem) 20rem, (min-width: 32rem) 45vw, 90vw"
              />
            </PhotoLink>
          </li>
        );
      })}
    </ul>
  );
}
