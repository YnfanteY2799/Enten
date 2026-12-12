import { Link } from "react-router";
import { m } from "motion/react";

/** Router `Link` with motion props (hover, tap, entrance spreads), created once at module scope. */
const MotionLink = m.create(Link);

export default MotionLink;
