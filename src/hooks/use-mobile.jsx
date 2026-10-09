import * as React from "react"

const MOBILE_BREAKPOINT = 768

function detectTouch() {
  if (typeof navigator !== "undefined" && navigator.maxTouchPoints != null) {
    return navigator.maxTouchPoints > 0
  }
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(pointer: coarse)").matches
  }
  return false
}

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState(() => {
    if (typeof window === "undefined") return false
    const width = window.innerWidth
    const touch = detectTouch()
    return width < MOBILE_BREAKPOINT || (touch && width < 1440)
  })

  React.useEffect(() => {
    const compute = () => {
      const width = window.innerWidth
      const touch = detectTouch()
      return width < MOBILE_BREAKPOINT || (touch && width < 1440)
    }
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    const onChange = () => {
      setIsMobile(compute())
    }
    mql.addEventListener("change", onChange)
    setIsMobile(compute())
    return () => mql.removeEventListener("change", onChange);
  }, [])

  return !!isMobile
}