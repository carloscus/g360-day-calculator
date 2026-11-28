<script lang="ts">
  interface Props {
    class?: string
    'aria-hidden'?: boolean | 'true' | 'false'
  }

  let { class: className = '', ...props }: Props = $props()
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width="200"
  height="50"
  viewBox="0 0 200 50"
  class={className}
  {...props}
>
  <circle cx="15" cy="15" r="4" fill="var(--g360-muted)" /> 
  <circle cx="15" cy="30" r="4" fill="var(--g360-accent)" /> 
  <circle cx="15" cy="45" r="4" fill="var(--g360-muted)" /> 
  <path d="M35 15 L 50 30 L 35 45" fill="none" stroke="var(--g360-accent)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="62" y="32" font-family="Arial Black, sans-serif" font-weight="bold" font-size="28" fill="var(--g360-text)">G360</text>
  <text x="62" y="46" font-family="monospace" font-size="9" fill="var(--g360-muted)" letter-spacing="3">BY CCUSI</text>
</svg>
