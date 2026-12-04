// textarea の高さを中身に合わせて伸び縮みさせる({@attach autosize} で使う)
export function autosize(textarea: HTMLTextAreaElement) {
  const resize = () => {
    textarea.style.height = 'auto'
    textarea.style.height = `${textarea.scrollHeight}px`
  }
  resize()
  textarea.addEventListener('input', resize)
  return () => textarea.removeEventListener('input', resize)
}
