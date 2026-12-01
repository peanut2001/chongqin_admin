import type { ReactNode } from 'react'
import styled from 'styled-components'

/**
 * 渐变悬浮提示：鼠标悬停时提示气泡从上方升起（沿用设计稿 Tooltip 的样式：黄红渐变、底部小三角、上浮淡入）。
 * 设计稿的触发按钮为 50px，这里包裹任意元素（如 24px 的步骤圆点），气泡位置相应调小；
 * 文字不换行，字号 12px。外层不能有 overflow: hidden，否则气泡会被裁掉。
 */
export function GradientTooltip({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <StyledWrapper>
      {children}
      <span className='tooltip' role='tooltip'>
        {label}
      </span>
    </StyledWrapper>
  )
}

const StyledWrapper = styled.span`
  position: relative;
  display: inline-flex;
  justify-content: center;

  .tooltip {
    position: absolute;
    top: -24px;
    z-index: 30;
    opacity: 0;
    background-color: #ffe53b;
    background-image: linear-gradient(147deg, #ffe53b 0%, #ff2525 74%);
    color: white;
    padding: 5px 10px;
    border-radius: 5px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition-duration: 0.2s;
    pointer-events: none;
    letter-spacing: 0.5px;
    font-size: 12px;
    line-height: 1.2;
    white-space: nowrap;
  }

  .tooltip::before {
    position: absolute;
    content: '';
    width: 10px;
    height: 10px;
    background-color: #ff2525;
    background-size: 1000%;
    background-position: center;
    transform: rotate(45deg);
    bottom: -15%;
    transition-duration: 0.3s;
    z-index: -1;
  }

  &:hover .tooltip {
    top: -42px;
    opacity: 1;
    transition-duration: 0.3s;
  }
`
