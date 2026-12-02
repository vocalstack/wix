import React from 'react';
import ReactDOM from 'react-dom/client';
import r2wc from 'react-to-webcomponent';

export function element<P extends object>(Component: React.ComponentType<P>, props: (keyof P & string)[]): CustomElementConstructor {
  const Base = r2wc(Component, React, ReactDOM, { props: Object.fromEntries(props.map((p) => [p, 'string'])) as any }) as unknown as { new (): HTMLElement };
  return class extends Base {
    connectedCallback() {
      if (!this.style.display) this.style.display = 'block';
      if (!this.style.height) this.style.height = '100%';
      (Base.prototype as { connectedCallback?: () => void }).connectedCallback?.call(this);
    }
  };
}
