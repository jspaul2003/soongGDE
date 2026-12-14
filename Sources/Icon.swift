import AppKit
@main struct Icon {
    static func main() throws {
        for size in [16,32,128,256,512] {
            for factor in [1,2] {
                let dim = size*factor
                let bitmap = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:dim,pixelsHigh:dim,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
                NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:bitmap)
                let ctx = NSGraphicsContext.current!.cgContext
                ctx.scaleBy(x:CGFloat(dim)/1024,y:CGFloat(dim)/1024)
                let box = CGRect(x:95,y:95,width:834,height:834)
                let plate = NSBezierPath(roundedRect:box,xRadius:194,yRadius:194)
                ctx.saveGState()
                ctx.setShadow(offset:CGSize(width:0,height:-12),blur:25,color:NSColor.black.withAlphaComponent(0.22).cgColor)
                NSColor.white.setFill()
                plate.fill()
                ctx.restoreGState()
                NSGradient(starting:NSColor(calibratedRed:0.025,green:0.30,blue:0.32,alpha:1),
                           ending:NSColor(calibratedRed:0.06,green:0.56,blue:0.48,alpha:1))!.draw(in:plate,angle:60)
                func arc(_ rad:CGFloat,_ a:CGFloat,_ b:CGFloat,_ color:NSColor) {
                    let line = NSBezierPath()
                    line.appendArc(withCenter:NSPoint(x:512,y:512),radius:rad,startAngle:a,endAngle:b)
                    line.lineWidth=83;line.lineCapStyle = .round
                    color.setStroke()
                    line.stroke()
                }
                arc(279,46,318,.white)
                arc(143,225,495,NSColor(calibratedRed:0.44,green:0.94,blue:0.81,alpha:1))
                arc(279,-10,10,NSColor(calibratedRed:1,green:0.71,blue:0.35,alpha:1))
                let out="build/soongGDE.iconset/icon_\(size)x\(size)"+(factor==2 ? "@2x":"")+".png"
                try bitmap.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:out))
            }
        }
    }
}
