import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import React from 'react'

type Props = {}

function Home({ }: Props) {
  return (
    <div>
      <Card>
        <CardHeader>
          <CardTitle>DockMore</CardTitle>
        </CardHeader>
        <CardContent>
          <h1>Home Page</h1>
        </CardContent>
      </Card>
    </div>
  )
}

export default Home